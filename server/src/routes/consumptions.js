const express = require('express');
const router = express.Router();
const { round2, generateRevenueEntry, generateCostEntry } = require('../utils/accounting-engine');

// GET /api/consumptions — 消耗列表
router.get('/consumptions', (req, res) => {
  const db = req.app.get('db');
  try {
    const consumptions = db.prepare(`
      SELECT co.*,
        ca.tiktok_account_id, ca.customer_id,
        c.name AS customer_name,
        a.name AS agent_name
      FROM consumptions co
      LEFT JOIN customer_accounts ca ON co.account_id = ca.id
      LEFT JOIN customers c ON ca.customer_id = c.id
      LEFT JOIN agents a ON ca.agent_id = a.id
      ORDER BY co.consume_date DESC, co.created_at DESC
    `).all();
    res.json(consumptions);
  } catch (err) {
    console.error('[Consumptions] 列表查询失败:', err);
    res.status(500).json({ error: '查询消耗列表失败' });
  }
});

// POST /api/consumptions — 录入消耗
router.post('/consumptions', (req, res) => {
  const db = req.app.get('db');
  const { account_id, consume_date, total_consume, gift_amount } = req.body;
  if (!account_id || !consume_date || total_consume === undefined) {
    return res.status(400).json({ error: '账户ID、消耗日期和总消耗不能为空' });
  }

  try {
    const account = db.prepare(`
      SELECT ca.*, c.name AS customer_name, a.name AS agent_name, a.rebate_rate AS agent_rebate_rate
      FROM customer_accounts ca
      LEFT JOIN customers c ON ca.customer_id = c.id
      LEFT JOIN agents a ON ca.agent_id = a.id
      WHERE ca.id = ?
    `).get(account_id);

    if (!account) {
      return res.status(404).json({ error: '账户不存在' });
    }
    if (account.status === 'sealed') {
      return res.status(400).json({ error: '账户已封户，无法录入消耗' });
    }

    const gift = gift_amount || 0;
    const validConsume = round2(total_consume - gift);

    if (validConsume > account.remaining_credit) {
      return res.status(400).json({ error: `有效消耗${validConsume}超过账户剩余额度${account.remaining_credit}` });
    }

    // 含税收入 = 客户预付金额 ÷ 客户总投放额度 × 实际有效消耗
    const taxInclusiveRevenue = account.total_credit > 0
      ? round2(account.total_credit > 0 ? (account.total_credit - account.rebate_rate * account.total_credit) / account.total_credit * validConsume : 0)
      : round2(validConsume);

    const doConsume = db.transaction(() => {
      // 1. 插入消耗记录
      const insertStmt = db.prepare(`
        INSERT INTO consumptions (account_id, consume_date, total_consume, gift_amount, valid_consume, input_method, reconcile_status)
        VALUES (?, ?, ?, ?, ?, 'manual', 'pending')
      `);
      const result = insertStmt.run(account_id, consume_date, total_consume, gift, validConsume);
      const consumptionId = result.lastInsertRowid;

      // 2. 扣减账户remaining_credit，更新consumed
      db.prepare(`
        UPDATE customer_accounts
        SET remaining_credit = remaining_credit - ?, consumed = consumed + ?
        WHERE id = ?
      `).run(validConsume, validConsume, account_id);

      // 3. 记录额度变动
      db.prepare(`
        INSERT INTO credit_changes (account_id, change_type, amount, related_doc_id, related_doc_type, remark)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(account_id, 'consume', validConsume, consumptionId, 'consumption', `投放消耗(总${total_consume},赠送${gift})`);

      // 4. 生成会计分录 — 收入确认
      generateRevenueEntry(db, consumptionId, taxInclusiveRevenue, account.customer_name);

      // 5. 生成会计分录 — 成本确认
      generateCostEntry(db, consumptionId, validConsume, account.agent_name);

      // 6. 更新一代授信的used_credit
      const agentCredit = db.prepare(`
        SELECT * FROM agent_credits WHERE agent_id = ? AND approval_status = 'approved'
      `).get(account.agent_id);
      if (agentCredit) {
        db.prepare(`
          UPDATE agent_credits SET used_credit = used_credit + ?, remaining_credit = remaining_credit - ?
          WHERE id = ?
        `).run(validConsume, validConsume, agentCredit.id);
      }

      return consumptionId;
    });

    const consumptionId = doConsume();

    const consumption = db.prepare(`
      SELECT co.*, ca.tiktok_account_id, ca.customer_id, c.name AS customer_name, a.name AS agent_name
      FROM consumptions co
      LEFT JOIN customer_accounts ca ON co.account_id = ca.id
      LEFT JOIN customers c ON ca.customer_id = c.id
      LEFT JOIN agents a ON ca.agent_id = a.id
      WHERE co.id = ?
    `).get(consumptionId);

    res.status(201).json(consumption);
  } catch (err) {
    console.error('[Consumptions] 录入失败:', err);
    res.status(500).json({ error: '录入消耗失败' });
  }
});

// POST /api/consumptions/batch — 批量导入
router.post('/consumptions/batch', (req, res) => {
  const db = req.app.get('db');
  const { records } = req.body;
  if (!Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ error: '请提供消耗记录数组' });
  }

  try {
    const results = [];
    const errors = [];

    const doBatch = db.transaction(() => {
      for (let i = 0; i < records.length; i++) {
        const { account_id, consume_date, total_consume, gift_amount } = records[i];
        if (!account_id || !consume_date || total_consume === undefined) {
          errors.push({ index: i, error: '账户ID、消耗日期和总消耗不能为空' });
          continue;
        }

        const account = db.prepare(`
          SELECT ca.*, c.name AS customer_name, a.name AS agent_name
          FROM customer_accounts ca
          LEFT JOIN customers c ON ca.customer_id = c.id
          LEFT JOIN agents a ON ca.agent_id = a.id
          WHERE ca.id = ?
        `).get(account_id);

        if (!account) {
          errors.push({ index: i, error: `账户${account_id}不存在` });
          continue;
        }
        if (account.status === 'sealed') {
          errors.push({ index: i, error: `账户${account_id}已封户` });
          continue;
        }

        const gift = gift_amount || 0;
        const validConsume = round2(total_consume - gift);

        if (validConsume > account.remaining_credit) {
          errors.push({ index: i, error: `有效消耗${validConsume}超过账户剩余额度${account.remaining_credit}` });
          continue;
        }

        const taxInclusiveRevenue = account.total_credit > 0
          ? round2((account.total_credit - account.rebate_rate * account.total_credit) / account.total_credit * validConsume)
          : round2(validConsume);

        // 插入消耗记录
        const insertStmt = db.prepare(`
          INSERT INTO consumptions (account_id, consume_date, total_consume, gift_amount, valid_consume, input_method, reconcile_status)
          VALUES (?, ?, ?, ?, ?, 'batch', 'pending')
        `);
        const r = insertStmt.run(account_id, consume_date, total_consume, gift, validConsume);
        const consumptionId = r.lastInsertRowid;

        // 扣减账户
        db.prepare(`
          UPDATE customer_accounts
          SET remaining_credit = remaining_credit - ?, consumed = consumed + ?
          WHERE id = ?
        `).run(validConsume, validConsume, account_id);

        // 额度变动
        db.prepare(`
          INSERT INTO credit_changes (account_id, change_type, amount, related_doc_id, related_doc_type, remark)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(account_id, 'consume', validConsume, consumptionId, 'consumption', `批量导入消耗`);

        // 会计分录
        generateRevenueEntry(db, consumptionId, taxInclusiveRevenue, account.customer_name);
        generateCostEntry(db, consumptionId, validConsume, account.agent_name);

        // 更新一代授信
        const agentCredit = db.prepare(`
          SELECT * FROM agent_credits WHERE agent_id = ? AND approval_status = 'approved'
        `).get(account.agent_id);
        if (agentCredit) {
          db.prepare(`
            UPDATE agent_credits SET used_credit = used_credit + ?, remaining_credit = remaining_credit - ?
            WHERE id = ?
          `).run(validConsume, validConsume, agentCredit.id);
        }

        results.push({ index: i, id: consumptionId });
      }
    });

    doBatch();

    res.json({ success: results.length, errors: errors.length, results, errors });
  } catch (err) {
    console.error('[Consumptions] 批量导入失败:', err);
    res.status(500).json({ error: '批量导入消耗失败' });
  }
});

module.exports = router;
