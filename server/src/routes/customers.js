const express = require('express');
const router = express.Router();

// GET /api/customers — 客户列表（join账户信息）
router.get('/customers', (req, res) => {
  const db = req.app.get('db');
  try {
    const customers = db.prepare(`
      SELECT c.*,
        COUNT(ca.id) AS account_count,
        COALESCE(SUM(ca.total_credit), 0) AS total_credit,
        COALESCE(SUM(ca.consumed), 0) AS total_consumed,
        COALESCE(SUM(ca.remaining_credit), 0) AS total_remaining
      FROM customers c
      LEFT JOIN customer_accounts ca ON c.id = ca.customer_id AND ca.status != 'sealed'
      GROUP BY c.id
      ORDER BY c.created_at DESC
    `).all();
    res.json(customers);
  } catch (err) {
    console.error('[Customers] 列表查询失败:', err);
    res.status(500).json({ error: '查询客户列表失败' });
  }
});

// POST /api/customers — 新增客户
router.post('/customers', (req, res) => {
  const db = req.app.get('db');
  const { name, bindSales, status } = req.body;
  if (!name) {
    return res.status(400).json({ error: '客户名称不能为空' });
  }
  try {
    const stmt = db.prepare(`
      INSERT INTO customers (name, bindSales, status)
      VALUES (?, ?, ?)
    `);
    const result = stmt.run(name, bindSales || null, status || 'active');
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(customer);
  } catch (err) {
    console.error('[Customers] 新增失败:', err);
    res.status(500).json({ error: '新增客户失败' });
  }
});

// PUT /api/customers/:id — 编辑客户
router.put('/customers/:id', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  const { name, bindSales, status } = req.body;
  try {
    const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: '客户不存在' });
    }
    db.prepare(`
      UPDATE customers SET name = ?, bindSales = ?, status = ?
      WHERE id = ?
    `).run(
      name || existing.name,
      bindSales !== undefined ? bindSales : existing.bindSales,
      status || existing.status,
      id
    );
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    res.json(customer);
  } catch (err) {
    console.error('[Customers] 编辑失败:', err);
    res.status(500).json({ error: '编辑客户失败' });
  }
});

// DELETE /api/customers/:id — 删除客户
router.delete('/customers/:id', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  try {
    const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: '客户不存在' });
    }
    // 检查是否有关联账户
    const accounts = db.prepare('SELECT COUNT(*) AS cnt FROM customer_accounts WHERE customer_id = ?').get(id);
    if (accounts.cnt > 0) {
      return res.status(400).json({ error: '该客户下存在关联账户，无法删除' });
    }
    db.prepare('DELETE FROM customers WHERE id = ?').run(id);
    res.json({ message: '删除成功' });
  } catch (err) {
    console.error('[Customers] 删除失败:', err);
    res.status(500).json({ error: '删除客户失败' });
  }
});

// GET /api/customers/:id/accounts — 获取客户的所有账户
router.get('/customers/:id/accounts', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  try {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) {
      return res.status(404).json({ error: '客户不存在' });
    }
    const accounts = db.prepare(`
      SELECT ca.*, a.name AS agent_name, a.rebate_rate AS agent_rebate_rate
      FROM customer_accounts ca
      LEFT JOIN agents a ON ca.agent_id = a.id
      WHERE ca.customer_id = ?
      ORDER BY ca.created_at DESC
    `).all(id);
    res.json(accounts);
  } catch (err) {
    console.error('[Customers] 查询账户失败:', err);
    res.status(500).json({ error: '查询客户账户失败' });
  }
});

module.exports = router;
