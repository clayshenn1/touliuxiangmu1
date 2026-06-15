const express = require('express');
const router = express.Router();

// GET /api/reconciliation/bills — 一代账单列表
router.get('/reconciliation/bills', (req, res) => {
  const db = req.app.get('db');
  try {
    const bills = db.prepare(`
      SELECT ab.*, a.name AS agent_name
      FROM agent_bills ab
      LEFT JOIN agents a ON ab.agent_id = a.id
      ORDER BY ab.created_at DESC
    `).all();
    res.json(bills);
  } catch (err) {
    console.error('[Reconciliation] 账单列表查询失败:', err);
    res.status(500).json({ error: '查询账单列表失败' });
  }
});

// POST /api/reconciliation/bills — 导入账单
router.post('/reconciliation/bills', (req, res) => {
  const db = req.app.get('db');
  const { agent_id, bill_period, details } = req.body;
  if (!agent_id || !bill_period) {
    return res.status(400).json({ error: '一代ID和账单期间不能为空' });
  }

  try {
    const agent = db.prepare('SELECT * FROM agents WHERE id = ?').get(agent_id);
    if (!agent) {
      return res.status(404).json({ error: '一代不存在' });
    }

    const detailList = Array.isArray(details) ? details : [];
    const totalAmount = detailList.reduce((sum, d) => sum + (d.amount || 0), 0);

    const doImport = db.transaction(() => {
      // 插入账单主表
      const billStmt = db.prepare(`
        INSERT INTO agent_bills (agent_id, bill_period, total_amount, matched_amount, difference, reconcile_status)
        VALUES (?, ?, ?, 0, ?, 'pending')
      `);
      const billResult = billStmt.run(agent_id, bill_period, totalAmount, totalAmount);
      const billId = billResult.lastInsertRowid;

      // 插入账单明细
      const detailStmt = db.prepare(`
        INSERT INTO agent_bill_details (bill_id, amount, matched_consumption_id, match_difference)
        VALUES (?, ?, NULL, 0)
      `);
      for (const d of detailList) {
        detailStmt.run(billId, d.amount);
      }

      return billId;
    });

    const billId = doImport();
    const bill = db.prepare(`
      SELECT ab.*, a.name AS agent_name
      FROM agent_bills ab
      LEFT JOIN agents a ON ab.agent_id = a.id
      WHERE ab.id = ?
    `).get(billId);
    res.status(201).json(bill);
  } catch (err) {
    console.error('[Reconciliation] 导入账单失败:', err);
    res.status(500).json({ error: '导入账单失败' });
  }
});

// GET /api/reconciliation/bills/:id/details — 账单明细
router.get('/reconciliation/bills/:id/details', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  try {
    const bill = db.prepare('SELECT * FROM agent_bills WHERE id = ?').get(id);
    if (!bill) {
      return res.status(404).json({ error: '账单不存在' });
    }
    const details = db.prepare(`
      SELECT abd.*,
        co.consume_date, co.total_consume, co.valid_consume, co.gift_amount,
        ca.tiktok_account_id, c.name AS customer_name
      FROM agent_bill_details abd
      LEFT JOIN consumptions co ON abd.matched_consumption_id = co.id
      LEFT JOIN customer_accounts ca ON co.account_id = ca.id
      LEFT JOIN customers c ON ca.customer_id = c.id
      WHERE abd.bill_id = ?
      ORDER BY abd.created_at
    `).all(id);
    res.json({ bill, details });
  } catch (err) {
    console.error('[Reconciliation] 查询明细失败:', err);
    res.status(500).json({ error: '查询账单明细失败' });
  }
});

// POST /api/reconciliation/bills/:id/match — 智能匹配
router.post('/reconciliation/bills/:id/match', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  try {
    const bill = db.prepare(`
      SELECT ab.*, a.name AS agent_name
      FROM agent_bills ab
      LEFT JOIN agents a ON ab.agent_id = a.id
      WHERE ab.id = ?
    `).get(id);
    if (!bill) {
      return res.status(404).json({ error: '账单不存在' });
    }

    // 获取未匹配的账单明细
    const unmatchedDetails = db.prepare(`
      SELECT * FROM agent_bill_details WHERE bill_id = ? AND matched_consumption_id IS NULL
    `).all(id);

    // 获取该一代下未对账的消耗记录
    const unmatchedConsumptions = db.prepare(`
      SELECT co.*, ca.tiktok_account_id, c.name AS customer_name
      FROM consumptions co
      LEFT JOIN customer_accounts ca ON co.account_id = ca.id
      LEFT JOIN customers c ON ca.customer_id = c.id
      WHERE ca.agent_id = ? AND co.reconcile_status = 'pending'
      ORDER BY co.consume_date
    `).all(bill.agent_id);

    const matches = [];

    const doMatch = db.transaction(() => {
      for (const detail of unmatchedDetails) {
        // 按金额精确匹配
        const exactMatch = unmatchedConsumptions.find(c =>
          Math.abs(c.valid_consume - detail.amount) < 0.01 && !c._matched
        );
        if (exactMatch) {
          exactMatch._matched = true;
          db.prepare(`
            UPDATE agent_bill_details
            SET matched_consumption_id = ?, match_difference = 0
            WHERE id = ?
          `).run(exactMatch.id, detail.id);

          db.prepare(`
            UPDATE consumptions SET reconcile_status = 'matched' WHERE id = ?
          `).run(exactMatch.id);

          matches.push({
            detail_id: detail.id,
            consumption_id: exactMatch.id,
            match_type: 'exact',
            difference: 0,
            customer_name: exactMatch.customer_name,
            consume_date: exactMatch.consume_date,
            amount: exactMatch.valid_consume
          });
          continue;
        }

        // 模糊匹配：金额差异在5%以内
        const fuzzyMatch = unmatchedConsumptions.find(c =>
          !c._matched && Math.abs(c.valid_consume - detail.amount) / detail.amount < 0.05
        );
        if (fuzzyMatch) {
          fuzzyMatch._matched = true;
          const diff = round2(detail.amount - fuzzyMatch.valid_consume);
          db.prepare(`
            UPDATE agent_bill_details
            SET matched_consumption_id = ?, match_difference = ?
            WHERE id = ?
          `).run(fuzzyMatch.id, diff, detail.id);

          db.prepare(`
            UPDATE consumptions SET reconcile_status = 'matched' WHERE id = ?
          `).run(fuzzyMatch.id);

          matches.push({
            detail_id: detail.id,
            consumption_id: fuzzyMatch.id,
            match_type: 'fuzzy',
            difference: diff,
            customer_name: fuzzyMatch.customer_name,
            consume_date: fuzzyMatch.consume_date,
            amount: fuzzyMatch.valid_consume
          });
        }
      }

      // 更新账单的已匹配金额
      const matchedAmount = db.prepare(`
        SELECT COALESCE(SUM(abd.amount), 0) AS total
        FROM agent_bill_details abd
        WHERE abd.bill_id = ? AND abd.matched_consumption_id IS NOT NULL
      `).get(id).total;

      db.prepare(`
        UPDATE agent_bills SET matched_amount = ?, difference = total_amount - ?
        WHERE id = ?
      `).run(matchedAmount, matchedAmount, id);
    });

    doMatch();

    res.json({ matches, total: matches.length });
  } catch (err) {
    console.error('[Reconciliation] 智能匹配失败:', err);
    res.status(500).json({ error: '智能匹配失败' });
  }
});

function round2(n) {
  return Math.round(n * 100) / 100;
}

// PUT /api/reconciliation/details/:id/confirm — 确认匹配
router.put('/reconciliation/details/:id/confirm', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  const { consumption_id } = req.body;
  if (!consumption_id) {
    return res.status(400).json({ error: '消耗记录ID不能为空' });
  }
  try {
    const detail = db.prepare('SELECT * FROM agent_bill_details WHERE id = ?').get(id);
    if (!detail) {
      return res.status(404).json({ error: '账单明细不存在' });
    }

    const consumption = db.prepare('SELECT * FROM consumptions WHERE id = ?').get(consumption_id);
    if (!consumption) {
      return res.status(404).json({ error: '消耗记录不存在' });
    }

    const diff = round2(detail.amount - consumption.valid_consume);

    db.prepare(`
      UPDATE agent_bill_details SET matched_consumption_id = ?, match_difference = ?
      WHERE id = ?
    `).run(consumption_id, diff, id);

    db.prepare(`
      UPDATE consumptions SET reconcile_status = 'confirmed' WHERE id = ?
    `).run(consumption_id);

    // 更新账单匹配金额
    const matchedAmount = db.prepare(`
      SELECT COALESCE(SUM(abd.amount), 0) AS total
      FROM agent_bill_details abd
      WHERE abd.bill_id = ? AND abd.matched_consumption_id IS NOT NULL
    `).get(detail.bill_id).total;

    db.prepare(`
      UPDATE agent_bills SET matched_amount = ?, difference = total_amount - ?
      WHERE id = ?
    `).run(matchedAmount, matchedAmount, detail.bill_id);

    const updated = db.prepare(`
      SELECT abd.*, co.consume_date, co.valid_consume, ca.tiktok_account_id, c.name AS customer_name
      FROM agent_bill_details abd
      LEFT JOIN consumptions co ON abd.matched_consumption_id = co.id
      LEFT JOIN customer_accounts ca ON co.account_id = ca.id
      LEFT JOIN customers c ON ca.customer_id = c.id
      WHERE abd.id = ?
    `).get(id);

    res.json(updated);
  } catch (err) {
    console.error('[Reconciliation] 确认匹配失败:', err);
    res.status(500).json({ error: '确认匹配失败' });
  }
});

module.exports = router;
