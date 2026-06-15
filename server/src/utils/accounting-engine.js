/**
 * 会计分录生成引擎
 * 封装所有会计分录的生成逻辑，税率6%
 */

const TAX_RATE = 0.06;

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * 预收充值入账：借 银行存款，贷 预收账款
 */
function generatePrepayEntry(db, receiptId, amount, customerName) {
  const entryDate = new Date().toISOString().slice(0, 10);
  const stmt = db.prepare(`
    INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    entryDate, 'prepay', `${customerName}预付充值`,
    '银行存款', round2(amount),
    `预收账款-${customerName}`, round2(amount),
    receiptId, 'bank_receipt'
  );
  return result.lastInsertRowid;
}

/**
 * 收入确认：借 预收账款，贷 主营业务收入 + 应交税费-销项税额
 * 含税收入 = 客户预付金额 ÷ 客户总投放额度 × 实际有效消耗
 * 不含税 = 含税 / 1.06
 */
function generateRevenueEntry(db, consumptionId, taxInclusiveRevenue, customerName) {
  const entryDate = new Date().toISOString().slice(0, 10);
  const taxExclusive = round2(taxInclusiveRevenue / (1 + TAX_RATE));
  const taxAmount = round2(taxInclusiveRevenue - taxExclusive);

  const stmt = db.prepare(`
    INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // 借：预收账款
  const entry1 = stmt.run(
    entryDate, 'revenue', `${customerName}投放消耗确认收入`,
    `预收账款-${customerName}`, round2(taxInclusiveRevenue),
    '主营业务收入-投流收入', taxExclusive,
    consumptionId, 'consumption'
  );

  // 贷：应交税费-销项税额
  const stmt2 = db.prepare(`
    INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt2.run(
    entryDate, 'revenue_tax', `${customerName}投放消耗销项税`,
    `预收账款-${customerName}`, 0,
    '应交税费-销项税额', taxAmount,
    consumptionId, 'consumption'
  );

  return entry1.lastInsertRowid;
}

/**
 * 成本确认：借 主营业务成本，贷 应付账款-一代
 */
function generateCostEntry(db, consumptionId, validConsume, agentName) {
  const entryDate = new Date().toISOString().slice(0, 10);
  const stmt = db.prepare(`
    INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    entryDate, 'cost', `${agentName}投放成本确认`,
    '主营业务成本-投流成本', round2(validConsume),
    `应付账款-${agentName}`, round2(validConsume),
    consumptionId, 'consumption'
  );
  return result.lastInsertRowid;
}

/**
 * 一代返点预估：借 应收账款-一代（预估返点），贷 其他业务收入-返点收入 + 应交税费-销项税额
 */
function generateRebateEstimateEntry(db, agentId, rebateAmount, agentName) {
  const entryDate = new Date().toISOString().slice(0, 10);
  const taxExclusive = round2(rebateAmount / (1 + TAX_RATE));
  const taxAmount = round2(rebateAmount - taxExclusive);

  const stmt = db.prepare(`
    INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const entry1 = stmt.run(
    entryDate, 'rebate', `${agentName}返点预估`,
    `应收账款-${agentName}(预估返点)`, round2(rebateAmount),
    '其他业务收入-返点收入', taxExclusive,
    agentId, 'rebate_agent'
  );

  const stmt2 = db.prepare(`
    INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt2.run(
    entryDate, 'rebate_tax', `${agentName}返点销项税`,
    `应收账款-${agentName}(预估返点)`, 0,
    '应交税费-销项税额', taxAmount,
    agentId, 'rebate_agent'
  );

  return entry1.lastInsertRowid;
}

/**
 * 封户操作：退回剩余额度，借 预收账款，贷 银行存款（或营业外支出）
 */
function generateSealEntry(db, accountId, remainingPrepay, customerName) {
  const entryDate = new Date().toISOString().slice(0, 10);
  const stmt = db.prepare(`
    INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    entryDate, 'seal', `${customerName}封户退回剩余额度`,
    `预收账款-${customerName}`, round2(remainingPrepay),
    '银行存款', round2(remainingPrepay),
    accountId, 'seal'
  );
  return result.lastInsertRowid;
}

/**
 * 一代付款：借 应付账款-一代，贷 银行存款
 */
function generatePaymentEntry(db, billId, amount, agentName) {
  const entryDate = new Date().toISOString().slice(0, 10);
  const stmt = db.prepare(`
    INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    entryDate, 'payment', `${agentName}付款`,
    `应付账款-${agentName}`, round2(amount),
    '银行存款', round2(amount),
    billId, 'agent_bill'
  );
  return result.lastInsertRowid;
}

/**
 * 返点结算差额调整
 */
function generateRebateAdjustEntry(db, agentId, adjustAmount, agentName) {
  const entryDate = new Date().toISOString().slice(0, 10);
  const taxExclusive = round2(Math.abs(adjustAmount) / (1 + TAX_RATE));
  const taxAmount = round2(Math.abs(adjustAmount) - taxExclusive);

  if (adjustAmount > 0) {
    // 实际大于预估，补提
    const stmt = db.prepare(`
      INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      entryDate, 'rebate_adjust', `${agentName}返点结算补提`,
      `应收账款-${agentName}(预估返点)`, round2(adjustAmount),
      '其他业务收入-返点收入', taxExclusive,
      agentId, 'rebate_adjust'
    );
    const stmt2 = db.prepare(`
      INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt2.run(
      entryDate, 'rebate_adjust_tax', `${agentName}返点结算补提税`,
      `应收账款-${agentName}(预估返点)`, 0,
      '应交税费-销项税额', taxAmount,
      agentId, 'rebate_adjust'
    );
  } else if (adjustAmount < 0) {
    // 实际小于预估，冲回
    const stmt = db.prepare(`
      INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      entryDate, 'rebate_adjust', `${agentName}返点结算冲回`,
      '其他业务收入-返点收入', round2(Math.abs(adjustAmount)),
      `应收账款-${agentName}(预估返点)`, round2(Math.abs(adjustAmount)),
      agentId, 'rebate_adjust'
    );
  }
}

/**
 * 返点抵扣应付：借 应付账款-一代，贷 应收账款-一代（预估返点）
 */
function generateRebateOffsetEntry(db, agentId, offsetAmount, agentName) {
  const entryDate = new Date().toISOString().slice(0, 10);
  const stmt = db.prepare(`
    INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    entryDate, 'rebate_offset', `${agentName}返点抵扣应付`,
    `应付账款-${agentName}`, round2(offsetAmount),
    `应收账款-${agentName}(预估返点)`, round2(offsetAmount),
    agentId, 'rebate_offset'
  );
  return result.lastInsertRowid;
}

module.exports = {
  TAX_RATE,
  round2,
  generatePrepayEntry,
  generateRevenueEntry,
  generateCostEntry,
  generateRebateEstimateEntry,
  generateSealEntry,
  generatePaymentEntry,
  generateRebateAdjustEntry,
  generateRebateOffsetEntry,
};
