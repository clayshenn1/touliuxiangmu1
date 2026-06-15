const express = require('express');
const router = express.Router();

// GET /api/agents — 一代列表
router.get('/agents', (req, res) => {
  const db = req.app.get('db');
  try {
    const agents = db.prepare(`
      SELECT a.*, 
        COALESCE(ac.total_credit, 0) AS credit_total,
        COALESCE(ac.used_credit, 0) AS credit_used,
        COALESCE(ac.remaining_credit, 0) AS credit_remaining
      FROM agents a
      LEFT JOIN agent_credits ac ON a.id = ac.agent_id AND ac.approval_status = 'approved'
      ORDER BY a.created_at DESC
    `).all();
    res.json(agents);
  } catch (err) {
    console.error('[Agents] 列表查询失败:', err);
    res.status(500).json({ error: '查询一代列表失败' });
  }
});

// POST /api/agents — 新增一代
router.post('/agents', (req, res) => {
  const db = req.app.get('db');
  const { name, contact_person, rebate_rate, payment_term, invoice_requirement } = req.body;
  if (!name) {
    return res.status(400).json({ error: '一代名称不能为空' });
  }
  try {
    const stmt = db.prepare(`
      INSERT INTO agents (name, contact_person, rebate_rate, payment_term, invoice_requirement)
      VALUES (?, ?, ?, ?, ?)
    `);
    const result = stmt.run(name, contact_person || null, rebate_rate || 0, payment_term || null, invoice_requirement || null);
    const agent = db.prepare('SELECT * FROM agents WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(agent);
  } catch (err) {
    console.error('[Agents] 新增失败:', err);
    res.status(500).json({ error: '新增一代失败' });
  }
});

// PUT /api/agents/:id — 编辑一代
router.put('/agents/:id', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  const { name, contact_person, rebate_rate, payment_term, invoice_requirement } = req.body;
  try {
    const existing = db.prepare('SELECT * FROM agents WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: '一代不存在' });
    }
    db.prepare(`
      UPDATE agents SET name = ?, contact_person = ?, rebate_rate = ?, payment_term = ?, invoice_requirement = ?
      WHERE id = ?
    `).run(
      name || existing.name,
      contact_person !== undefined ? contact_person : existing.contact_person,
      rebate_rate !== undefined ? rebate_rate : existing.rebate_rate,
      payment_term !== undefined ? payment_term : existing.payment_term,
      invoice_requirement !== undefined ? invoice_requirement : existing.invoice_requirement,
      id
    );
    const agent = db.prepare('SELECT * FROM agents WHERE id = ?').get(id);
    res.json(agent);
  } catch (err) {
    console.error('[Agents] 编辑失败:', err);
    res.status(500).json({ error: '编辑一代失败' });
  }
});

// DELETE /api/agents/:id — 删除一代
router.delete('/agents/:id', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  try {
    const existing = db.prepare('SELECT * FROM agents WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: '一代不存在' });
    }
    // 检查是否有关联账户
    const accounts = db.prepare('SELECT COUNT(*) AS cnt FROM customer_accounts WHERE agent_id = ?').get(id);
    if (accounts.cnt > 0) {
      return res.status(400).json({ error: '该一代下存在关联账户，无法删除' });
    }
    db.prepare('DELETE FROM agents WHERE id = ?').run(id);
    res.json({ message: '删除成功' });
  } catch (err) {
    console.error('[Agents] 删除失败:', err);
    res.status(500).json({ error: '删除一代失败' });
  }
});

module.exports = router;
