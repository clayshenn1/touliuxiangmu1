const express = require('express');
const router = express.Router();
const { round2, TAX_RATE, generatePrepayEntry, generateRevenueEntry, generateCostEntry, generateRebateEstimateEntry } = require('../utils/accounting-engine');

// GET /api/accounting/entries — 会计分录列表（支持按type/日期筛选）
router.get('/accounting/entries', (req, res) => {
  const db = req.app.get('db');
  const { type, start_date, end_date, page = 1, limit = 50 } = req.query;
  try {
    let sql = 'SELECT * FROM accounting_entries WHERE 1=1';
    const params = [];

    if (type) {
      sql += ' AND entry_type = ?';
      params.push(type);
    }
    if (start_date) {
      sql += ' AND entry_date >= ?';
      params.push(start_date);
    }
    if (end_date) {
      sql += ' AND entry_date <= ?';
      params.push(end_date);
    }

    // 统计总数
    const countSql = sql.replace('SELECT *', 'SELECT COUNT(*) AS total');
    const total = db.prepare(countSql).get(...params).total;

    sql += ' ORDER BY entry_date DESC, id DESC LIMIT ? OFFSET ?';
    const offset = (parseInt(page) - 1) * parseInt(limit);
    params.push(parseInt(limit), offset);

    const entries = db.prepare(sql).all(...params);
    res.json({ entries, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    console.error('[Accounting] 分录查询失败:', err);
    res.status(500).json({ error: '查询会计分录失败' });
  }
});

// POST /api/accounting/generate — 一键生成指定月份全套会计入账底稿
router.post('/accounting/generate', (req, res) => {
  const db = req.app.get('db');
  const { period } = req.body; // format: '2026-06'
  if (!period) {
    return res.status(400).json({ error: '请指定生成期间(YYYY-MM)' });
  }

  try {
    const generated = {
      prepay: [],
      revenue: [],
      cost: [],
      rebate: []
    };

    const doGenerate = db.transaction(() => {
      // 1. 预收充值分录
      const receipts = db.prepare(`
        SELECT br.*, c.name AS customer_name
        FROM bank_receipts br
        LEFT JOIN customers c ON br.claimed_customer_id = c.id
        WHERE br.claim_status = 'claimed' AND strftime('%Y-%m', br.claimed_at) = ?
      `).all(period);

      for (const r of receipts) {
        const entryId = generatePrepayEntry(db, r.id, r.amount, r.customer_name || '未知客户');
        generated.prepay.push({ receipt_id: r.id, amount: r.amount, customer: r.customer_name });
      }

      // 2. 收入确认分录
      const consumptions = db.prepare(`
        SELECT co.*, c.name AS customer_name, a.name AS agent_name,
          ca.total_credit, ca.rebate_rate
        FROM consumptions co
        LEFT JOIN customer_accounts ca ON co.account_id = ca.id
        LEFT JOIN customers c ON ca.customer_id = c.id
        LEFT JOIN agents a ON ca.agent_id = a.id
        WHERE strftime('%Y-%m', co.consume_date) = ?
      `).all(period);

      for (const co of consumptions) {
        const taxInclusiveRevenue = co.total_credit > 0
          ? round2((co.total_credit - co.rebate_rate * co.total_credit) / co.total_credit * co.valid_consume)
          : round2(co.valid_consume);

        generateRevenueEntry(db, co.id, taxInclusiveRevenue, co.customer_name);
        generated.revenue.push({ consumption_id: co.id, revenue: taxInclusiveRevenue, customer: co.customer_name });

        // 3. 成本确认分录
        generateCostEntry(db, co.id, co.valid_consume, co.agent_name);
        generated.cost.push({ consumption_id: co.id, cost: co.valid_consume, agent: co.agent_name });
      }

      // 4. 返点计提分录
      const agentRebates = db.prepare(`
        SELECT r.*, a.name AS agent_name
        FROM rebates r
        LEFT JOIN agents a ON r.related_id = a.id
        WHERE r.rebate_type = 'agent_rebate' AND r.period = ? AND r.settlement_status = 'estimated'
      `).all(period);

      for (const rb of agentRebates) {
        generateRebateEstimateEntry(db, rb.related_id, rb.amount, rb.agent_name);
        generated.rebate.push({ rebate_id: rb.id, amount: rb.amount, agent: rb.agent_name });
      }
    });

    doGenerate();

    res.json({
      period,
      generated,
      summary: {
        prepay_count: generated.prepay.length,
        revenue_count: generated.revenue.length,
        cost_count: generated.cost.length,
        rebate_count: generated.rebate.length
      }
    });
  } catch (err) {
    console.error('[Accounting] 生成底稿失败:', err);
    res.status(500).json({ error: '生成会计入账底稿失败' });
  }
});

// GET /api/accounting/summary — 获取月度汇总
router.get('/accounting/summary', (req, res) => {
  const db = req.app.get('db');
  const { period } = req.query;
  if (!period) {
    return res.status(400).json({ error: '请指定查询期间(YYYY-MM)' });
  }

  try {
    // 预收汇总
    const prepay = db.prepare(`
      SELECT COALESCE(SUM(debit_amount), 0) AS total_prepay
      FROM accounting_entries
      WHERE entry_type = 'prepay' AND strftime('%Y-%m', entry_date) = ?
    `).get(period);

    // 收入汇总
    const revenue = db.prepare(`
      SELECT COALESCE(SUM(credit_amount), 0) AS total_revenue
      FROM accounting_entries
      WHERE entry_type = 'revenue' AND credit_account = '主营业务收入-投流收入' AND strftime('%Y-%m', entry_date) = ?
    `).get(period);

    // 成本汇总
    const cost = db.prepare(`
      SELECT COALESCE(SUM(debit_amount), 0) AS total_cost
      FROM accounting_entries
      WHERE entry_type = 'cost' AND strftime('%Y-%m', entry_date) = ?
    `).get(period);

    // 返点汇总
    const rebate = db.prepare(`
      SELECT COALESCE(SUM(credit_amount), 0) AS total_rebate
      FROM accounting_entries
      WHERE entry_type = 'rebate' AND credit_account = '其他业务收入-返点收入' AND strftime('%Y-%m', entry_date) = ?
    `).get(period);

    // 封户损益汇总
    const seal = db.prepare(`
      SELECT COALESCE(SUM(debit_amount), 0) AS total_seal
      FROM accounting_entries
      WHERE entry_type = 'seal' AND strftime('%Y-%m', entry_date) = ?
    `).get(period);

    // 毛利 = 收入 - 成本
    const totalRevenue = revenue.total_revenue || 0;
    const totalCost = cost.total_cost || 0;
    const grossProfit = round2(totalRevenue - totalCost);
    const grossMargin = totalRevenue > 0 ? round2(grossProfit / totalRevenue * 100) : 0;

    res.json({
      period,
      prepay: round2(prepay.total_prepay || 0),
      revenue: round2(totalRevenue),
      cost: round2(totalCost),
      gross_profit: grossProfit,
      gross_margin: grossMargin,
      rebate: round2(rebate.total_rebate || 0),
      seal: round2(seal.total_seal || 0)
    });
  } catch (err) {
    console.error('[Accounting] 汇总查询失败:', err);
    res.status(500).json({ error: '查询月度汇总失败' });
  }
});

module.exports = router;
