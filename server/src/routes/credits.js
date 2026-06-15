const express = require('express');
const router = express.Router();

// GET /api/credits — 一代授信列表
router.get('/credits', (req, res) => {
  const db = req.app.get('db');
  try {
    const credits = db.prepare(`
      SELECT ac.*, a.name AS agent_name
      FROM agent_credits ac
      LEFT JOIN agents a ON ac.agent_id = a.id
      ORDER BY ac.created_at DESC
    `).all();
    res.json(credits);
  } catch (err) {
    console.error('[Credits] 列表查询失败:', err);
    res.status(500).json({ error: '查询授信列表失败' });
  }
});

// POST /api/credits — 新增授信申请
router.post('/credits', (req, res) => {
  const db = req.app.get('db');
  const { agent_id, total_credit } = req.body;
  if (!agent_id || !total_credit) {
    return res.status(400).json({ error: '一代ID和授信额度不能为空' });
  }
  try {
    const agent = db.prepare('SELECT * FROM agents WHERE id = ?').get(agent_id);
    if (!agent) {
      return res.status(404).json({ error: '一代不存在' });
    }
    const stmt = db.prepare(`
      INSERT INTO agent_credits (agent_id, total_credit, used_credit, remaining_credit, approval_status)
      VALUES (?, ?, 0, ?, 'pending')
    `);
    const result = stmt.run(agent_id, total_credit, total_credit);
    const credit = db.prepare(`
      SELECT ac.*, a.name AS agent_name
      FROM agent_credits ac
      LEFT JOIN agents a ON ac.agent_id = a.id
      WHERE ac.id = ?
    `).get(result.lastInsertRowid);
    res.status(201).json(credit);
  } catch (err) {
    console.error('[Credits] 新增失败:', err);
    res.status(500).json({ error: '新增授信申请失败' });
  }
});

// PUT /api/credits/:id/approve — 审批通过
router.put('/credits/:id/approve', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  try {
    const credit = db.prepare('SELECT * FROM agent_credits WHERE id = ?').get(id);
    if (!credit) {
      return res.status(404).json({ error: '授信记录不存在' });
    }
    if (credit.approval_status === 'approved') {
      return res.status(400).json({ error: '该授信已审批通过' });
    }
    db.prepare(`
      UPDATE agent_credits SET approval_status = 'approved' WHERE id = ?
    `).run(id);
    const updated = db.prepare(`
      SELECT ac.*, a.name AS agent_name
      FROM agent_credits ac
      LEFT JOIN agents a ON ac.agent_id = a.id
      WHERE ac.id = ?
    `).get(id);
    res.json(updated);
  } catch (err) {
    console.error('[Credits] 审批失败:', err);
    res.status(500).json({ error: '审批操作失败' });
  }
});

// PUT /api/credits/:id/reject — 审批驳回
router.put('/credits/:id/reject', (req, res) => {
  const db = req.app.get('db');
  const { id } = req.params;
  try {
    const credit = db.prepare('SELECT * FROM agent_credits WHERE id = ?').get(id);
    if (!credit) {
      return res.status(404).json({ error: '授信记录不存在' });
    }
    if (credit.approval_status === 'approved') {
      return res.status(400).json({ error: '该授信已审批通过，无法驳回' });
    }
    db.prepare(`
      UPDATE agent_credits SET approval_status = 'rejected', remaining_credit = 0 WHERE id = ?
    `).run(id);
    const updated = db.prepare(`
      SELECT ac.*, a.name AS agent_name
      FROM agent_credits ac
      LEFT JOIN agents a ON ac.agent_id = a.id
      WHERE ac.id = ?
    `).get(id);
    res.json(updated);
  } catch (err) {
    console.error('[Credits] 驳回失败:', err);
    res.status(500).json({ error: '驳回操作失败' });
  }
});

module.exports = router;
