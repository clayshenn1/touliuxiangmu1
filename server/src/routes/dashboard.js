const express = require('express');
const router = express.Router();
const { round2 } = require('../utils/accounting-engine');

// GET /api/dashboard/overview — 总览数据
router.get('/dashboard/overview', (req, res) => {
  const db = req.app.get('db');
  try {
    const totalCustomers = db.prepare('SELECT COUNT(*) AS count FROM customers WHERE status = \'active\'').get().count;
    const totalConsumed = db.prepare('SELECT COALESCE(SUM(consumed), 0) AS total FROM customer_accounts WHERE status != \'sealed\'').get().total;
    const totalRevenue = db.prepare(`
      SELECT COALESCE(SUM(credit_amount), 0) AS total
      FROM accounting_entries
      WHERE entry_type = 'revenue' AND credit_account = '主营业务收入-投流收入'
    `).get().total;
    const totalCost = db.prepare(`
      SELECT COALESCE(SUM(debit_amount), 0) AS total
      FROM accounting_entries
      WHERE entry_type = 'cost'
    `).get().total;
    const grossProfit = round2(totalRevenue - totalCost);
    const grossMargin = totalRevenue > 0 ? round2(grossProfit / totalRevenue * 100) : 0;

    const totalCredit = db.prepare('SELECT COALESCE(SUM(remaining_credit), 0) AS total FROM customer_accounts WHERE status != \'sealed\'').get().total;
    const unclaimedPayments = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) AS total FROM bank_receipts WHERE claim_status = 'unclaimed'
    `).get().total;

    res.json({
      total_customers: totalCustomers,
      total_consumed: round2(totalConsumed),
      total_revenue: round2(totalRevenue),
      total_cost: round2(totalCost),
      gross_profit: grossProfit,
      gross_margin: grossMargin,
      total_remaining_credit: round2(totalCredit),
      unclaimed_payments: round2(unclaimedPayments)
    });
  } catch (err) {
    console.error('[Dashboard] 总览查询失败:', err);
    res.status(500).json({ error: '查询总览数据失败' });
  }
});

// GET /api/dashboard/customer-stats — 客户维度统计
router.get('/dashboard/customer-stats', (req, res) => {
  const db = req.app.get('db');
  try {
    const stats = db.prepare(`
      SELECT c.id, c.name,
        COALESCE(SUM(ca.total_credit), 0) AS total_credit,
        COALESCE(SUM(ca.consumed), 0) AS total_consumed,
        COALESCE(SUM(ca.remaining_credit), 0) AS total_remaining,
        COUNT(ca.id) AS account_count
      FROM customers c
      LEFT JOIN customer_accounts ca ON c.id = ca.customer_id AND ca.status != 'sealed'
      GROUP BY c.id
      ORDER BY total_consumed DESC
    `).all();

    for (const s of stats) {
      s.total_credit = round2(s.total_credit);
      s.total_consumed = round2(s.total_consumed);
      s.total_remaining = round2(s.total_remaining);
    }

    res.json(stats);
  } catch (err) {
    console.error('[Dashboard] 客户统计查询失败:', err);
    res.status(500).json({ error: '查询客户统计失败' });
  }
});

// GET /api/dashboard/agent-stats — 一代维度统计
router.get('/dashboard/agent-stats', (req, res) => {
  const db = req.app.get('db');
  try {
    const stats = db.prepare(`
      SELECT a.id, a.name, a.rebate_rate,
        COALESCE(ac.total_credit, 0) AS total_credit,
        COALESCE(ac.used_credit, 0) AS used_credit,
        COALESCE(ac.remaining_credit, 0) AS remaining_credit,
        COALESCE(agent_consume.total_consume, 0) AS total_consume,
        COALESCE(agent_rebate.total_rebate, 0) AS total_rebate,
        COALESCE(agent_payable.total_payable, 0) AS total_payable
      FROM agents a
      LEFT JOIN agent_credits ac ON a.id = ac.agent_id AND ac.approval_status = 'approved'
      LEFT JOIN (
        SELECT ca.agent_id, COALESCE(SUM(ca.consumed), 0) AS total_consume
        FROM customer_accounts ca WHERE ca.status != 'sealed'
        GROUP BY ca.agent_id
      ) agent_consume ON a.id = agent_consume.agent_id
      LEFT JOIN (
        SELECT r.related_id, COALESCE(SUM(r.amount), 0) AS total_rebate
        FROM rebates r WHERE r.rebate_type = 'agent_rebate'
        GROUP BY r.related_id
      ) agent_rebate ON a.id = agent_rebate.related_id
      LEFT JOIN (
        SELECT ae.related_doc_id, COALESCE(SUM(ae.debit_amount), 0) AS total_payable
        FROM accounting_entries ae
        WHERE ae.entry_type = 'cost'
        GROUP BY ae.related_doc_id
      ) agent_payable ON a.id = agent_payable.related_doc_id
      ORDER BY a.name
    `).all();

    for (const s of stats) {
      s.total_credit = round2(s.total_credit);
      s.used_credit = round2(s.used_credit);
      s.remaining_credit = round2(s.remaining_credit);
      s.total_consume = round2(s.total_consume);
      s.total_rebate = round2(s.total_rebate);
      s.total_payable = round2(s.total_payable);
    }

    res.json(stats);
  } catch (err) {
    console.error('[Dashboard] 一代统计查询失败:', err);
    res.status(500).json({ error: '查询一代统计失败' });
  }
});

// GET /api/dashboard/finance-stats — 财务维度统计
router.get('/dashboard/finance-stats', (req, res) => {
  const db = req.app.get('db');
  const { period } = req.query;
  try {
    let periodFilter = '';
    const params = [];
    if (period) {
      periodFilter = ' AND strftime(\'%Y-%m\', entry_date) = ?';
      params.push(period);
    }

    // 收入
    const revenue = db.prepare(`
      SELECT COALESCE(SUM(credit_amount), 0) AS total
      FROM accounting_entries
      WHERE entry_type = 'revenue' AND credit_account = '主营业务收入-投流收入'${periodFilter}
    `).get(...params);

    // 成本
    const cost = db.prepare(`
      SELECT COALESCE(SUM(debit_amount), 0) AS total
      FROM accounting_entries
      WHERE entry_type = 'cost'${periodFilter}
    `).get(...params);

    // 封户损益
    const seal = db.prepare(`
      SELECT COALESCE(SUM(debit_amount), 0) AS total
      FROM accounting_entries
      WHERE entry_type = 'seal'${periodFilter}
    `).get(...params);

    // 待认款
    const unclaimed = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) AS total
      FROM bank_receipts
      WHERE claim_status = 'unclaimed'
    `).get();

    // 待付款（应付账款-一代的余额）
    const payable = db.prepare(`
      SELECT COALESCE(SUM(debit_amount), 0) - COALESCE(SUM(credit_amount), 0) AS total
      FROM accounting_entries
      WHERE debit_account LIKE '应付账款-%' OR credit_account LIKE '应付账款-%'
    `).get();

    const totalRevenue = round2(revenue.total || 0);
    const totalCost = round2(cost.total || 0);
    const grossProfit = round2(totalRevenue - totalCost);
    const grossMargin = totalRevenue > 0 ? round2(grossProfit / totalRevenue * 100) : 0;

    res.json({
      period: period || 'all',
      revenue: totalRevenue,
      cost: totalCost,
      gross_profit: grossProfit,
      gross_margin: grossMargin,
      seal_loss: round2(seal.total || 0),
      unclaimed_payments: round2(unclaimed.total || 0),
      accounts_payable: round2(Math.max(0, (payable.total || 0)))
    });
  } catch (err) {
    console.error('[Dashboard] 财务统计查询失败:', err);
    res.status(500).json({ error: '查询财务统计失败' });
  }
});

module.exports = router;
