const express = require('express');
const router = express.Router();
const { round2, generateSealEntry } = require('../utils/accounting-engine');

// GET /api/accounts — 账户列表
router.get('/accounts', (req, res) => {
  const db = req.app.get('db');
  try {
    const accounts = db.prepare(`
      SELECT ca.*, c.name AS customer_name, a.name AS agent_name
      FROM customer_accounts ca
      LEFT JOIN customers c ON ca.customer_id = c.id
      LEFT JOIN agents a ON ca.agent_id = a.id
      ORDER BY ca.created_at DESC
    `).all();
    res.json(accounts);
  } catch (err) {
    console.error('[Accounts] 列表查询失败:', err);
    res.status(500).json({ error: '查询账户列表失败' });
  }
});

// POST /api/accounts — 新增账户
router.post('/accounts', (req, res) => {
  const db = req.app.get('db');
  const { customer_id, agent_id, tiktok_account_id, rebate_rate } = req.body;
  if (!customer_id || !agent_id) {
    return res.status(400).json({ error: '客户ID和一代ID不能为空' });
  }
  try {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customer_id);
    if (!customer) {
      return res.status(404).json({ error: '客户不存在' });
    }
    const agent = db.prepare('SELECT * FROM agents WHERE id = ?').get(agent_id);
    if (!agent) {
      return res.status(404).json({ error: '一代不存在' });
    }
    const stmt = db.prepare(`
      INSERT INTO customer_accounts (customer_id, agent_id, tiktok_account_id, rebate_rate, total_credit, consumed, remaining_credit, status)
      VALUES (?, ?, ?, ?, 0, 0, 0, 'active')
    `);
    const result = stmt.run(customer_id, agent_id, tiktok_account_id || null, rebate_rate || 0);
    const account = db.prepare(`
      SELECT ca.*, c.name AS customer_name, a.name AS agent_name
      FROM customer_accounts ca
      LEFT JOIN customers c ON ca.customer_id = c.id
      LEFT JOIN agents a ON ca.agent_id = a.id
      WHERE ca.id = ?
    `).get(result.lastInsertRowid);
    res.status(201).json(account);
  } catch (err) {
    console.error('[Accounts] 新增失败:', err);
    res.status(500).json({ error: '新增账户失败' });
  }
});

// PUT /api/accounts/:id — 编辑账户
router.put('/accounts/:id', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  const { tiktok_account_id, rebate_rate, status } = req.body;
  try {
    const existing = db.prepare('SELECT * FROM customer_accounts WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: '账户不存在' });
    }
    db.prepare(`
      UPDATE customer_accounts SET tiktok_account_id = ?, rebate_rate = ?, status = ?
      WHERE id = ?
    `).run(
      tiktok_account_id !== undefined ? tiktok_account_id : existing.tiktok_account_id,
      rebate_rate !== undefined ? rebate_rate : existing.rebate_rate,
      status || existing.status,
      id
    );
    const account = db.prepare(`
      SELECT ca.*, c.name AS customer_name, a.name AS agent_name
      FROM customer_accounts ca
      LEFT JOIN customers c ON ca.customer_id = c.id
      LEFT JOIN agents a ON ca.agent_id = a.id
      WHERE ca.id = ?
    `).get(id);
    res.json(account);
  } catch (err) {
    console.error('[Accounts] 编辑失败:', err);
    res.status(500).json({ error: '编辑账户失败' });
  }
});

// GET /api/accounts/:id/credit-changes — 获取账户额度变动记录
router.get('/accounts/:id/credit-changes', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  try {
    const account = db.prepare('SELECT * FROM customer_accounts WHERE id = ?').get(id);
    if (!account) {
      return res.status(404).json({ error: '账户不存在' });
    }
    const changes = db.prepare(`
      SELECT * FROM credit_changes
      WHERE account_id = ?
      ORDER BY created_at DESC
    `).all(id);
    res.json(changes);
  } catch (err) {
    console.error('[Accounts] 查询额度变动失败:', err);
    res.status(500).json({ error: '查询额度变动失败' });
  }
});

// PUT /api/accounts/:id/seal — 封户操作
router.put('/accounts/:id/seal', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  try {
    const account = db.prepare(`
      SELECT ca.*, c.name AS customer_name
      FROM customer_accounts ca
      LEFT JOIN customers c ON ca.customer_id = c.id
      WHERE ca.id = ?
    `).get(id);
    if (!account) {
      return res.status(404).json({ error: '账户不存在' });
    }
    if (account.status === 'sealed') {
      return res.status(400).json({ error: '账户已封户' });
    }

    const remainingCredit = round2(account.remaining_credit);

    const doSeal = db.transaction(() => {
      // 更新账户状态为sealed
      db.prepare(`
        UPDATE customer_accounts SET status = 'sealed' WHERE id = ?
      `).run(id);

      // 剩余额度退回一代总池
      if (remainingCredit > 0) {
        // 记录额度变动
        db.prepare(`
          INSERT INTO credit_changes (account_id, change_type, amount, related_doc_id, related_doc_type, remark)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(id, 'seal_refund', remainingCredit, id, 'seal', '封户退回剩余额度');

        // 退回一代授信
        const agentCredit = db.prepare(`
          SELECT * FROM agent_credits WHERE agent_id = ? AND approval_status = 'approved'
        `).get(account.agent_id);
        if (agentCredit) {
          db.prepare(`
            UPDATE agent_credits SET used_credit = used_credit - ?, remaining_credit = remaining_credit + ?
            WHERE id = ?
          `).run(remainingCredit, remainingCredit, agentCredit.id);
        }

        // 生成会计分录
        generateSealEntry(db, id, remainingCredit, account.customer_name);
      }
    });

    doSeal();

    const updated = db.prepare(`
      SELECT ca.*, c.name AS customer_name, a.name AS agent_name
      FROM customer_accounts ca
      LEFT JOIN customers c ON ca.customer_id = c.id
      LEFT JOIN agents a ON ca.agent_id = a.id
      WHERE ca.id = ?
    `).get(id);
    res.json(updated);
  } catch (err) {
    console.error('[Accounts] 封户失败:', err);
    res.status(500).json({ error: '封户操作失败' });
  }
});

module.exports = router;
