const express = require('express');
const router = express.Router();
const { round2, generatePrepayEntry } = require('../utils/accounting-engine');

// GET /api/payments — 银行流水列表
router.get('/payments', (req, res) => {
  const db = req.app.get('db');
  try {
    const receipts = db.prepare(`
      SELECT br.*,
        c.name AS customer_name,
        ca.tiktok_account_id
      FROM bank_receipts br
      LEFT JOIN customers c ON br.claimed_customer_id = c.id
      LEFT JOIN customer_accounts ca ON br.claimed_account_id = ca.id
      ORDER BY br.created_at DESC
    `).all();
    res.json(receipts);
  } catch (err) {
    console.error('[Payments] 列表查询失败:', err);
    res.status(500).json({ error: '查询流水列表失败' });
  }
});

// POST /api/payments — 登记新流水
router.post('/payments', (req, res) => {
  const db = req.app.get('db');
  const { receipt_date, payer_name, amount, bank_ref } = req.body;
  if (!receipt_date || !amount) {
    return res.status(400).json({ error: '收款日期和金额不能为空' });
  }
  try {
    const stmt = db.prepare(`
      INSERT INTO bank_receipts (receipt_date, payer_name, amount, bank_ref, claim_status)
      VALUES (?, ?, ?, ?, 'unclaimed')
    `);
    const result = stmt.run(receipt_date, payer_name || null, amount, bank_ref || null);
    const receipt = db.prepare(`
      SELECT br.*, c.name AS customer_name, ca.tiktok_account_id
      FROM bank_receipts br
      LEFT JOIN customers c ON br.claimed_customer_id = c.id
      LEFT JOIN customer_accounts ca ON br.claimed_account_id = ca.id
      WHERE br.id = ?
    `).get(result.lastInsertRowid);
    res.status(201).json(receipt);
  } catch (err) {
    console.error('[Payments] 登记失败:', err);
    res.status(500).json({ error: '登记流水失败' });
  }
});

// PUT /api/payments/:id/claim — 认领流水
router.put('/payments/:id/claim', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  const { customer_id, account_id } = req.body;
  if (!customer_id || !account_id) {
    return res.status(400).json({ error: '客户ID和账户ID不能为空' });
  }
  try {
    const receipt = db.prepare('SELECT * FROM bank_receipts WHERE id = ?').get(id);
    if (!receipt) {
      return res.status(404).json({ error: '流水不存在' });
    }
    if (receipt.claim_status === 'claimed') {
      return res.status(400).json({ error: '该流水已被认领' });
    }

    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customer_id);
    if (!customer) {
      return res.status(404).json({ error: '客户不存在' });
    }

    const account = db.prepare(`
      SELECT ca.*, a.name AS agent_name
      FROM customer_accounts ca
      LEFT JOIN agents a ON ca.agent_id = a.id
      WHERE ca.id = ?
    `).get(account_id);
    if (!account) {
      return res.status(404).json({ error: '账户不存在' });
    }
    if (account.status === 'sealed') {
      return res.status(400).json({ error: '账户已封户，无法认领' });
    }

    // 计算分配额度 = 金额 * (1 + 客户返点比例)
    const allocatedCredit = round2(receipt.amount * (1 + account.rebate_rate));

    const doClaim = db.transaction(() => {
      // 1. 更新流水为claimed状态
      db.prepare(`
        UPDATE bank_receipts
        SET claim_status = 'claimed', claimed_customer_id = ?, claimed_account_id = ?, claimed_at = datetime('now')
        WHERE id = ?
      `).run(customer_id, account_id, id);

      // 2. 更新账户total_credit和remaining_credit
      db.prepare(`
        UPDATE customer_accounts
        SET total_credit = total_credit + ?, remaining_credit = remaining_credit + ?
        WHERE id = ?
      `).run(allocatedCredit, allocatedCredit, account_id);

      // 3. 记录额度变动
      db.prepare(`
        INSERT INTO credit_changes (account_id, change_type, amount, related_doc_id, related_doc_type, remark)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(account_id, 'recharge', allocatedCredit, id, 'bank_receipt', `${customer.name}预付充值，分配额度${allocatedCredit}`);

      // 4. 更新一代授信已用额度
      const agentCredit = db.prepare(`
        SELECT * FROM agent_credits WHERE agent_id = ? AND approval_status = 'approved'
      `).get(account.agent_id);
      if (agentCredit) {
        db.prepare(`
          UPDATE agent_credits
          SET used_credit = used_credit + ?, remaining_credit = remaining_credit - ?
          WHERE id = ?
        `).run(allocatedCredit, allocatedCredit, agentCredit.id);
      }

      // 5. 生成会计分录：借银行存款，贷预收账款
      generatePrepayEntry(db, id, receipt.amount, customer.name);
    });

    doClaim();

    const updated = db.prepare(`
      SELECT br.*, c.name AS customer_name, ca.tiktok_account_id
      FROM bank_receipts br
      LEFT JOIN customers c ON br.claimed_customer_id = c.id
      LEFT JOIN customer_accounts ca ON br.claimed_account_id = ca.id
      WHERE br.id = ?
    `).get(id);
    res.json(updated);
  } catch (err) {
    console.error('[Payments] 认领失败:', err);
    res.status(500).json({ error: '认领流水失败' });
  }
});

module.exports = router;
