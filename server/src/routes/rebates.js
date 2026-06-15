const express = require('express');
const router = express.Router();
const { round2, generateRebateEstimateEntry, generateRebateAdjustEntry, generateRebateOffsetEntry } = require('../utils/accounting-engine');

// GET /api/rebates — 返点列表
router.get('/rebates', (req, res) => {
  const db = req.app.get('db');
  try {
    const rebates = db.prepare(`
      SELECT r.*,
        CASE 
          WHEN r.rebate_type IN ('agent_monthly', 'agent_quarterly', 'agent_rebate') THEN a.name
          ELSE NULL
        END AS agent_name,
        CASE 
          WHEN r.rebate_type = 'customer_rebate' THEN ca.tiktok_account_id
          ELSE NULL
        END AS tiktok_account_id,
        CASE 
          WHEN r.rebate_type = 'customer_rebate' THEN c.name
          ELSE NULL
        END AS customer_name
      FROM rebates r
      LEFT JOIN agents a ON r.rebate_type IN ('agent_monthly', 'agent_quarterly', 'agent_rebate') AND r.related_id = a.id
      LEFT JOIN customer_accounts ca ON r.rebate_type = 'customer_rebate' AND r.related_id = ca.id
      LEFT JOIN customers c ON ca.customer_id = c.id
      ORDER BY r.created_at DESC
    `).all();
    res.json(rebates);
  } catch (err) {
    console.error('[Rebates] 列表查询失败:', err);
    res.status(500).json({ error: '查询返点列表失败' });
  }
});

// POST /api/rebates/estimate — 月度预估返点
router.post('/rebates/estimate', (req, res) => {
  const db = req.app.get('db');
  const { period, agent_id } = req.body;
  if (!period) {
    return res.status(400).json({ error: '预估期间不能为空' });
  }

  try {
    const results = [];

    const doEstimate = db.transaction(() => {
      // 查询一代列表
      let agentQuery = `
        SELECT a.*, COALESCE(ac.total_credit, 0) AS credit_total
        FROM agents a
        LEFT JOIN agent_credits ac ON a.id = ac.agent_id AND ac.approval_status = 'approved'
      `;
      const params = [];
      if (agent_id) {
        agentQuery += ' WHERE a.id = ?';
        params.push(agent_id);
      }
      const agents = db.prepare(agentQuery).all(...params);

      for (const agent of agents) {
        // 查询该一代下当月的有效消耗
        const consumeStats = db.prepare(`
          SELECT COALESCE(SUM(co.valid_consume), 0) AS total_valid_consume
          FROM consumptions co
          LEFT JOIN customer_accounts ca ON co.account_id = ca.id
          WHERE ca.agent_id = ? AND strftime('%Y-%m', co.consume_date) = ?
        `).get(agent.id, period);

        const totalValidConsume = consumeStats.total_valid_consume;
        if (totalValidConsume <= 0) continue;

        // 一代返点 = 一代返点比例 × 当月有效消耗
        const agentRebate = round2(agent.rebate_rate * totalValidConsume);

        if (agentRebate > 0) {
          // 检查是否已存在该期间该一代的预估返点
          const existing = db.prepare(`
            SELECT * FROM rebates
            WHERE rebate_type = 'agent_rebate' AND related_id = ? AND period = ? AND settlement_status = 'estimated'
          `).get(agent.id, period);

          if (existing) {
            // 更新已有预估
            db.prepare(`
              UPDATE rebates SET amount = ?, related_consume = ?
              WHERE id = ?
            `).run(agentRebate, totalValidConsume, existing.id);
            results.push({ ...existing, amount: agentRebate, related_consume: totalValidConsume });
          } else {
            // 新增预估记录
            const r = db.prepare(`
              INSERT INTO rebates (rebate_type, related_id, amount, related_consume, period, invoice_status, settlement_status)
              VALUES (?, ?, ?, ?, ?, 'pending', 'estimated')
            `).run('agent_rebate', agent.id, agentRebate, totalValidConsume, period);
            results.push({ id: r.lastInsertRowid, rebate_type: 'agent_rebate', related_id: agent.id, amount: agentRebate, period });
          }

          // 生成会计分录
          generateRebateEstimateEntry(db, agent.id, agentRebate, agent.name);
        }

        // 查询该一代下每个客户账户的消耗，生成客户返点
        const accountConsumes = db.prepare(`
          SELECT ca.id AS account_id, ca.rebate_rate, ca.customer_id,
            c.name AS customer_name,
            COALESCE(SUM(co.valid_consume), 0) AS account_consume
          FROM customer_accounts ca
          LEFT JOIN consumptions co ON co.account_id = ca.id AND strftime('%Y-%m', co.consume_date) = ?
          LEFT JOIN customers c ON ca.customer_id = c.id
          WHERE ca.agent_id = ? AND ca.status != 'sealed'
          GROUP BY ca.id
        `).all(period, agent.id);

        for (const ac of accountConsumes) {
          if (ac.account_consume <= 0 || ac.rebate_rate <= 0) continue;

          const customerRebate = round2(ac.rebate_rate * ac.account_consume);

          const existingCust = db.prepare(`
            SELECT * FROM rebates
            WHERE rebate_type = 'customer_rebate' AND related_id = ? AND period = ? AND settlement_status = 'estimated'
          `).get(ac.account_id, period);

          if (existingCust) {
            db.prepare(`
              UPDATE rebates SET amount = ?, related_consume = ?
              WHERE id = ?
            `).run(customerRebate, ac.account_consume, existingCust.id);
            results.push({ ...existingCust, amount: customerRebate });
          } else {
            const r = db.prepare(`
              INSERT INTO rebates (rebate_type, related_id, amount, related_consume, period, invoice_status, settlement_status)
              VALUES (?, ?, ?, ?, ?, 'pending', 'estimated')
            `).run('customer_rebate', ac.account_id, customerRebate, ac.account_consume, period);
            results.push({ id: r.lastInsertRowid, rebate_type: 'customer_rebate', related_id: ac.account_id, amount: customerRebate, period });
          }
        }
      }
    });

    doEstimate();
    res.json({ period, results, count: results.length });
  } catch (err) {
    console.error('[Rebates] 月度预估失败:', err);
    res.status(500).json({ error: '月度预估返点失败' });
  }
});

// POST /api/rebates/settle — 季度结算
router.post('/rebates/settle', (req, res) => {
  const db = req.app.get('db');
  const { period, agent_id } = req.body;
  if (!period) {
    return res.status(400).json({ error: '结算期间不能为空' });
  }

  try {
    const results = [];

    const doSettle = db.transaction(() => {
      // 查询指定期间的预估返点
      let query = `
        SELECT r.*, a.name AS agent_name
        FROM rebates r
        LEFT JOIN agents a ON r.rebate_type = 'agent_rebate' AND r.related_id = a.id
        WHERE r.period = ? AND r.rebate_type = 'agent_rebate' AND r.settlement_status = 'estimated'
      `;
      const params = [period];
      if (agent_id) {
        query += ' AND r.related_id = ?';
        params.push(agent_id);
      }
      const estimatedRebates = db.prepare(query).all(...params);

      for (const rebate of estimatedRebates) {
        // 计算实际返点（使用一代返点比例 * 实际有效消耗，这里与预估相同，差额为0）
        // 实际场景中，实际返点可能来自一代账单确认
        const actualRebate = rebate.amount; // 简化：实际=预估
        const adjustAmount = round2(actualRebate - rebate.amount);

        // 更新结算状态
        db.prepare(`
          UPDATE rebates SET settlement_status = 'settled' WHERE id = ?
        `).run(rebate.id);

        // 差额调整
        if (adjustAmount !== 0) {
          generateRebateAdjustEntry(db, rebate.related_id, adjustAmount, rebate.agent_name);
        }

        // 返点抵扣应付：借应付账款-一代 贷应收账款-一代（预估返点）
        generateRebateOffsetEntry(db, rebate.related_id, rebate.amount, rebate.agent_name);

        results.push({
          rebate_id: rebate.id,
          agent_name: rebate.agent_name,
          estimated: rebate.amount,
          actual: actualRebate,
          adjust: adjustAmount,
          offset: rebate.amount
        });
      }
    });

    doSettle();
    res.json({ period, results, count: results.length });
  } catch (err) {
    console.error('[Rebates] 季度结算失败:', err);
    res.status(500).json({ error: '季度结算失败' });
  }
});

module.exports = router;
