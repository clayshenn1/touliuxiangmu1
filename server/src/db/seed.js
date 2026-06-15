/**
 * 种子数据文件 - 10个完整业务案例
 *
 * 注意：如需重新生成数据，请先删除旧数据库文件：
 *   del data\touliu.db
 *   del data\touliu.db-shm
 *   del data\touliu.db-wal
 * 然后重启服务：npm start
 *
 * 税率：6%  不含税 = 含税 / 1.06  税额 = 不含税 × 0.06
 * 收入确认公式：含税收入 = 预付金额 ÷ 客户总投放额度 × 有效消耗
 */

const seed = (db) => {
  const agentCount = db.prepare('SELECT COUNT(*) AS count FROM agents').get();
  if (agentCount.count > 0) {
    console.log('[Seed] 数据已存在，跳过种子数据插入');
    return;
  }

  console.log('[Seed] 开始插入种子数据...');

  // ─── Prepared Statements ───────────────────────────────────────────────────

  const insertAgent = db.prepare(`
    INSERT INTO agents (name, contact_person, rebate_rate, payment_term, invoice_requirement)
    VALUES (?, ?, ?, ?, ?)
  `);

  const insertCustomer = db.prepare(`
    INSERT INTO customers (name, bindSales, status)
    VALUES (?, ?, ?)
  `);

  const insertAccount = db.prepare(`
    INSERT INTO customer_accounts (customer_id, agent_id, tiktok_account_id, rebate_rate, total_credit, consumed, remaining_credit, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertAgentCredit = db.prepare(`
    INSERT INTO agent_credits (agent_id, total_credit, used_credit, remaining_credit, approval_status)
    VALUES (?, ?, ?, ?, ?)
  `);

  const insertBankReceipt = db.prepare(`
    INSERT INTO bank_receipts (receipt_date, payer_name, amount, bank_ref, claim_status, claimed_customer_id, claimed_account_id, claimed_by, claimed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertCreditChange = db.prepare(`
    INSERT INTO credit_changes (account_id, change_type, amount, related_doc_id, related_doc_type, remark)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertConsumption = db.prepare(`
    INSERT INTO consumptions (account_id, consume_date, total_consume, gift_amount, valid_consume, input_method, reconcile_status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const insertAgentBill = db.prepare(`
    INSERT INTO agent_bills (agent_id, bill_period, total_amount, matched_amount, difference, reconcile_status)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertAgentBillDetail = db.prepare(`
    INSERT INTO agent_bill_details (bill_id, amount, matched_consumption_id, match_difference)
    VALUES (?, ?, ?, ?)
  `);

  const insertRebate = db.prepare(`
    INSERT INTO rebates (rebate_type, related_id, amount, related_consume, period, invoice_status, settlement_status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const insertAccountingEntry = db.prepare(`
    INSERT INTO accounting_entries (entry_date, entry_type, description, debit_account, debit_amount, credit_account, credit_amount, related_doc_id, related_doc_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertContract = db.prepare(`
    INSERT INTO contracts (customer_id, account_id, rebate_rate, payment_term, attachment_url)
    VALUES (?, ?, ?, ?, ?)
  `);

  // ─── Helper ────────────────────────────────────────────────────────────────
  const round2 = (n) => Math.round(n * 100) / 100;

  const transaction = db.transaction(() => {

    // ═══════════════════════════════════════════════════════════════════════════
    // 一. 一代主体（3个）
    // ═══════════════════════════════════════════════════════════════════════════

    // 一代A — 返点8%，月结，6%专票
    const agentAId = insertAgent.run('一代A', '李经理', 0.08, '月结', '增值税专用发票6%').lastInsertRowid;
    // 一代B — 返点6%，月结，6%专票
    const agentBId = insertAgent.run('一代B', '王经理', 0.06, '月结', '增值税专用发票6%').lastInsertRowid;
    // 一代C — 返点10%，半月结，6%专票
    const agentCId = insertAgent.run('一代C', '赵经理', 0.10, '半月结', '增值税专用发票6%').lastInsertRowid;

    // ═══════════════════════════════════════════════════════════════════════════
    // 二. 一代授信（3个）
    // ═══════════════════════════════════════════════════════════════════════════

    // 一代A：总500000，已用315000，剩185000，approved
    insertAgentCredit.run(agentAId, 500000, 315000, 185000, 'approved');
    // 一代B：总300000，已用120000，剩180000，approved
    insertAgentCredit.run(agentBId, 300000, 120000, 180000, 'approved');
    // 一代C：总200000，已用0，剩200000，pending
    insertAgentCredit.run(agentCId, 200000, 0, 200000, 'pending');

    // ═══════════════════════════════════════════════════════════════════════════
    // 三. 客户主体（5个）
    // ═══════════════════════════════════════════════════════════════════════════

    const custBId = insertCustomer.run('客户B', '张三', 'active').lastInsertRowid;
    const custDId = insertCustomer.run('客户D', '李四', 'active').lastInsertRowid;
    const custEId = insertCustomer.run('客户E', '张三', 'active').lastInsertRowid;
    const custFId = insertCustomer.run('客户F', '王五', 'active').lastInsertRowid;
    const custGId = insertCustomer.run('客户G', '李四', 'inactive').lastInsertRowid;

    // ═══════════════════════════════════════════════════════════════════════════
    // 四. 客户账户（7个）
    // ═══════════════════════════════════════════════════════════════════════════

    // acc1: 客户B-账户1，一代A，返点5%，105000/84000/0，sealed（封户）
    const acc1 = insertAccount.run(custBId, agentAId, 'tiktok_B_001', 0.05, 105000, 84000, 0, 'sealed').lastInsertRowid;
    // acc2: 客户D-账户1，一代A，返点3%，206000/150000/56000，active
    const acc2 = insertAccount.run(custDId, agentAId, 'tiktok_D_001', 0.03, 206000, 150000, 56000, 'active').lastInsertRowid;
    // acc3: 客户D-账户2，一代B，返点4%，52000/30000/22000，active
    const acc3 = insertAccount.run(custDId, agentBId, 'tiktok_D_002', 0.04, 52000, 30000, 22000, 'active').lastInsertRowid;
    // acc4: 客户E-账户1，一代A，返点5%，52500/0/52500，active（刚充值未消耗）
    const acc4 = insertAccount.run(custEId, agentAId, 'tiktok_E_001', 0.05, 52500, 0, 52500, 'active').lastInsertRowid;
    // acc5: 客户E-账户2，一代B，返点3%，72100/68000/4100，active（即将用完）
    const acc5 = insertAccount.run(custEId, agentBId, 'tiktok_E_002', 0.03, 72100, 68000, 4100, 'active').lastInsertRowid;
    // acc6: 客户F-账户1，一代C，返点6%，0/0/0，active（等待授信审批）
    const acc6 = insertAccount.run(custFId, agentCId, 'tiktok_F_001', 0.06, 0, 0, 0, 'active').lastInsertRowid;
    // acc7: 客户G-账户1，一代B，返点4%，41600/41600/0，sealed（消耗完封户）
    const acc7 = insertAccount.run(custGId, agentBId, 'tiktok_G_001', 0.04, 41600, 41600, 0, 'sealed').lastInsertRowid;

    // 合同
    insertContract.run(custBId, acc1, 0.05, '月结', null);
    insertContract.run(custDId, acc2, 0.03, '月结', null);
    insertContract.run(custDId, acc3, 0.04, '月结', null);
    insertContract.run(custEId, acc4, 0.05, '月结', null);
    insertContract.run(custEId, acc5, 0.03, '月结', null);
    insertContract.run(custFId, acc6, 0.06, '月结', null);
    insertContract.run(custGId, acc7, 0.04, '月结', null);

    // ═══════════════════════════════════════════════════════════════════════════
    // 五. 银行收款流水（8笔）
    // ═══════════════════════════════════════════════════════════════════════════

    // 1. 客户B预付100000 — 已认领，账户acc1
    const rec1 = insertBankReceipt.run(
      '2026-05-02', '客户B公司', 100000, 'BK202605020001',
      'claimed', custBId, acc1, '张三', '2026-05-02'
    ).lastInsertRowid;

    // 2. 客户D预付200000 — 已认领，账户acc2
    const rec2 = insertBankReceipt.run(
      '2026-05-03', '客户D公司', 200000, 'BK202605030001',
      'claimed', custDId, acc2, '李四', '2026-05-03'
    ).lastInsertRowid;

    // 3. 客户D预付50000 — 已认领，账户acc3（一代B账户）
    const rec3 = insertBankReceipt.run(
      '2026-05-03', '客户D公司', 50000, 'BK202605030002',
      'claimed', custDId, acc3, '李四', '2026-05-03'
    ).lastInsertRowid;

    // 4. 客户E预付50000 — 已认领，账户acc4
    const rec4 = insertBankReceipt.run(
      '2026-05-08', '客户E公司', 50000, 'BK202605080001',
      'claimed', custEId, acc4, '张三', '2026-05-08'
    ).lastInsertRowid;

    // 5. 客户E预付70000 — 已认领，账户acc5
    const rec5 = insertBankReceipt.run(
      '2026-05-08', '客户E公司', 70000, 'BK202605080002',
      'claimed', custEId, acc5, '张三', '2026-05-08'
    ).lastInsertRowid;

    // 6. 客户G预付40000 — 已认领，账户acc7
    const rec6 = insertBankReceipt.run(
      '2026-04-01', '客户G公司', 40000, 'BK202604010001',
      'claimed', custGId, acc7, '李四', '2026-04-01'
    ).lastInsertRowid;

    // 7. 未认领：深圳XX科技，80000
    insertBankReceipt.run(
      '2026-06-05', '深圳XX科技', 80000, 'BK202606050001',
      'unclaimed', null, null, null, null
    );

    // 8. 未认领：广州YY传媒，35000
    insertBankReceipt.run(
      '2026-06-08', '广州YY传媒', 35000, 'BK202606080001',
      'unclaimed', null, null, null, null
    );

    // ═══════════════════════════════════════════════════════════════════════════
    // 六. 额度变动记录
    // ═══════════════════════════════════════════════════════════════════════════

    // 客户B
    insertCreditChange.run(acc1, 'recharge', 105000, rec1, 'bank_receipt', '客户B预付充值（含2500赠金）');
    insertCreditChange.run(acc1, 'consume',  -84000, null, 'consumption', '投放消耗扣减额度');
    insertCreditChange.run(acc1, 'seal',     -21000, null, 'seal', '封户退回剩余额度');

    // 客户D-账户2（acc2）
    insertCreditChange.run(acc2, 'recharge', 206000, rec2, 'bank_receipt', '客户D账户1充值（含6000赠金）');
    insertCreditChange.run(acc2, 'consume', -150000, null, 'consumption', '累计消耗扣减额度');

    // 客户D-账户3（acc3）
    insertCreditChange.run(acc3, 'recharge', 52000, rec3, 'bank_receipt', '客户D账户2充值（含2000赠金）');
    insertCreditChange.run(acc3, 'consume', -30000, null, 'consumption', '累计消耗扣减额度');

    // 客户E-账户4（acc4）
    insertCreditChange.run(acc4, 'recharge', 52500, rec4, 'bank_receipt', '客户E账户1充值（含2500赠金）');

    // 客户E-账户5（acc5）
    insertCreditChange.run(acc5, 'recharge', 72100, rec5, 'bank_receipt', '客户E账户2充值（含2100赠金）');
    insertCreditChange.run(acc5, 'consume', -68000, null, 'consumption', '累计消耗扣减额度');

    // 客户G（acc7）
    insertCreditChange.run(acc7, 'recharge', 41600, rec6, 'bank_receipt', '客户G充值（含1600赠金）');
    insertCreditChange.run(acc7, 'consume', -41600, null, 'consumption', '全部消耗封户');

    // ═══════════════════════════════════════════════════════════════════════════
    // 七. 消耗记录（10条）
    // ═══════════════════════════════════════════════════════════════════════════

    // 1. 客户B-acc1：2026-05-15，总88000，赠4000，有效84000，matched
    const con1 = insertConsumption.run(acc1, '2026-05-15', 88000, 4000, 84000, 'manual', 'matched').lastInsertRowid;

    // 2. 客户D-acc2：2026-05-10，总55000，赠3000，有效52000，matched
    const con2 = insertConsumption.run(acc2, '2026-05-10', 55000, 3000, 52000, 'manual', 'matched').lastInsertRowid;

    // 3. 客户D-acc2：2026-05-20，总53000，赠2000，有效51000，matched
    const con3 = insertConsumption.run(acc2, '2026-05-20', 53000, 2000, 51000, 'manual', 'matched').lastInsertRowid;

    // 4. 客户D-acc2：2026-06-05，总50000，赠3000，有效47000，pending
    const con4 = insertConsumption.run(acc2, '2026-06-05', 50000, 3000, 47000, 'manual', 'pending').lastInsertRowid;

    // 5. 客户D-acc3：2026-05-25，总32000，赠2000，有效30000，matched
    const con5 = insertConsumption.run(acc3, '2026-05-25', 32000, 2000, 30000, 'manual', 'matched').lastInsertRowid;

    // 6. 客户E-acc5：2026-05-12，总35000，赠1500，有效33500，matched
    const con6 = insertConsumption.run(acc5, '2026-05-12', 35000, 1500, 33500, 'manual', 'matched').lastInsertRowid;

    // 7. 客户E-acc5：2026-05-28，总36000，赠1500，有效34500，matched
    const con7 = insertConsumption.run(acc5, '2026-05-28', 36000, 1500, 34500, 'manual', 'matched').lastInsertRowid;

    // 8. 客户G-acc7：2026-04-15，总22000，赠1000，有效21000，matched
    const con8 = insertConsumption.run(acc7, '2026-04-15', 22000, 1000, 21000, 'manual', 'matched').lastInsertRowid;

    // 9. 客户G-acc7：2026-05-05，总21600，赠1000，有效20600，matched
    const con9 = insertConsumption.run(acc7, '2026-05-05', 21600, 1000, 20600, 'manual', 'matched').lastInsertRowid;

    // 10. 客户F-acc6：无消耗记录（等待授信审批）

    // ═══════════════════════════════════════════════════════════════════════════
    // 八. 一代账单（2个）
    // ═══════════════════════════════════════════════════════════════════════════

    // 账单1：一代A，2026-05，总136000（84000+52000），已匹配136000，差异0，completed
    const bill1 = insertAgentBill.run(agentAId, '2026-05', 136000, 136000, 0, 'completed').lastInsertRowid;
    insertAgentBillDetail.run(bill1, 84000, con1, 0);   // 客户B消耗84000
    insertAgentBillDetail.run(bill1, 52000, con2, 0);   // 客户D消耗52000

    // 账单2：一代B，2026-05，总30500，已匹配30000，差异500，disputed
    const bill2 = insertAgentBill.run(agentBId, '2026-05', 30500, 30000, 500, 'disputed').lastInsertRowid;
    insertAgentBillDetail.run(bill2, 30000, con5, 0);   // 客户D-一代B消耗30000
    insertAgentBillDetail.run(bill2, 500, null, 500);   // 差异500未匹配

    // ═══════════════════════════════════════════════════════════════════════════
    // 九. 返点记录（5条）
    // ═══════════════════════════════════════════════════════════════════════════

    // 1. 一代A月度预估返点：84000×8%=6720，2026-05，estimated
    insertRebate.run('agent_monthly', agentAId, 6720, 84000, '2026-05', 'pending', 'estimated');

    // 2. 一代A月度预估返点：(52000+51000)×8%=8240，2026-05（客户D），estimated
    insertRebate.run('agent_monthly', agentAId, 8240, 103000, '2026-05', 'pending', 'estimated');

    // 3. 一代B月度预估返点：30000×6%=1800，2026-05，estimated
    insertRebate.run('agent_monthly', agentBId, 1800, 30000, '2026-05', 'pending', 'estimated');

    // 4. 客户B返点：消耗84000对应客户侧返点4000（充即返），settled
    insertRebate.run('customer_rebate', acc1, 4000, 84000, '2026-05', 'invoiced', 'settled');

    // 5. 一代A季度结算返点：实际14960（=6720+8240），settled
    insertRebate.run('agent_quarterly', agentAId, 14960, 187000, '2026-Q2', 'invoiced', 'settled');

    // ═══════════════════════════════════════════════════════════════════════════
    // 十. 会计凭证（约16条）
    // ═══════════════════════════════════════════════════════════════════════════

    // ─── 案例1：客户B完整流程 ─────────────────────────────────────────────────
    // 预付100000含税，实际分配额度105000（含赠金），
    // 收入确认：含税收入 = 100000/105000×84000 = 80000，不含税=75471.70，税6%=4528.30
    const B_taxInc  = round2(100000 / 105000 * 84000);              // 80000.00
    const B_exTax   = round2(B_taxInc / 1.06);                      // 75471.70
    const B_tax     = round2(B_exTax * 0.06);                       // 4528.30
    // 封户退回：预收账款剩余 = 100000 - 80000 = 20000，收营业外收入
    const B_sealInc = round2(100000 - B_taxInc);                    // 20000.00
    const B_sealEx  = round2(B_sealInc / 1.06);                     // 18867.92
    const B_sealTax = round2(B_sealEx * 0.06);                      // 1132.08
    // 进项抵扣：成本84000含税，不含税 = 84000/1.06 = 79245.28，进项税=79245.28×6%=4754.72
    const B_costEx  = round2(84000 / 1.06);                         // 79245.28
    const B_inputTax = round2(B_costEx * 0.06);                     // 4754.72

    // (1) 预付入账
    insertAccountingEntry.run('2026-05-02', 'prepay',
      '客户B预付充值100000',
      '银行存款', 100000, '预收账款-客户B', 100000,
      rec1, 'bank_receipt'
    );
    // (2) 收入确认
    insertAccountingEntry.run('2026-05-15', 'revenue',
      `客户B消耗确认含税收入${B_taxInc}（不含税${B_exTax}+税${B_tax}）`,
      '预收账款-客户B', B_taxInc, '主营业务收入-投流收入', B_exTax,
      con1, 'consumption'
    );
    insertAccountingEntry.run('2026-05-15', 'revenue_tax',
      '客户B收入对应销项税额',
      '主营业务收入', B_tax, '应交税费-销项税额', B_tax,
      con1, 'consumption'
    );
    // (3) 成本确认
    insertAccountingEntry.run('2026-05-15', 'cost',
      '客户B投放成本确认84000（一代A）',
      '主营业务成本', 84000, '应付账款-一代A', 84000,
      con1, 'consumption'
    );
    // (4) 一代A返点预估6720
    insertAccountingEntry.run('2026-05-31', 'rebate',
      '一代A返点预估6720（8%×84000）',
      '应收账款-一代A', 6720, '其他业务收入-返点收入', round2(6720 / 1.06),
      null, 'rebate_agent'
    );
    insertAccountingEntry.run('2026-05-31', 'rebate_tax',
      '一代A返点对应销项税额',
      '其他业务收入-返点收入', round2(6720 / 1.06 * 0.06), '应交税费-销项税额', round2(6720 / 1.06 * 0.06),
      null, 'rebate_agent'
    );
    // (5) 封户处理：剩余预收20000转营业外收入
    insertAccountingEntry.run('2026-05-20', 'seal',
      `客户B封户剩余预收${B_sealInc}转营业外收入`,
      '预收账款-客户B', B_sealInc, '营业外收入', B_sealEx,
      acc1, 'seal'
    );
    insertAccountingEntry.run('2026-05-20', 'seal_tax',
      '客户B封户销项税额',
      '营业外收入', B_sealTax, '应交税费-销项税额', B_sealTax,
      acc1, 'seal'
    );
    // (6) 付款给一代A
    insertAccountingEntry.run('2026-06-10', 'payment',
      '付款一代A投放成本84000',
      '应付账款-一代A', 84000, '银行存款', 84000,
      bill1, 'agent_bill'
    );
    // (7) 进项税额抵扣
    insertAccountingEntry.run('2026-06-10', 'input_tax',
      `收到一代A专票，进项税额抵扣${B_inputTax}`,
      '应交税费-进项税额', B_inputTax, '主营业务成本', B_inputTax,
      bill1, 'agent_bill'
    );

    // ─── 案例2：客户D正常消耗 ─────────────────────────────────────────────────
    // acc2：预付200000，总额度206000，5月有效消耗103000（52000+51000）
    // 含税收入 = 200000/206000×103000 = 100000.00，不含税=94339.62，税=5660.38
    const D_taxInc  = round2(200000 / 206000 * 103000);             // 100000.00
    const D_exTax   = round2(D_taxInc / 1.06);                      // 94339.62
    const D_tax     = round2(D_exTax * 0.06);                       // 5660.38

    // (8) 预付入账
    insertAccountingEntry.run('2026-05-03', 'prepay',
      '客户D预付充值200000（账户2）',
      '银行存款', 200000, '预收账款-客户D', 200000,
      rec2, 'bank_receipt'
    );
    // (9) 收入确认（5月两笔合计103000有效消耗）
    insertAccountingEntry.run('2026-05-20', 'revenue',
      `客户D账户2消耗103000确认含税收入${D_taxInc}（不含税${D_exTax}+税${D_tax}）`,
      '预收账款-客户D', D_taxInc, '主营业务收入-投流收入', D_exTax,
      con3, 'consumption'
    );
    insertAccountingEntry.run('2026-05-20', 'revenue_tax',
      '客户D账户2收入对应销项税额',
      '主营业务收入', D_tax, '应交税费-销项税额', D_tax,
      con3, 'consumption'
    );
    // (10) 成本确认
    insertAccountingEntry.run('2026-05-20', 'cost',
      '客户D账户2投放成本103000（一代A）',
      '主营业务成本', 103000, '应付账款-一代A', 103000,
      con3, 'consumption'
    );

    // ─── 案例3：客户E账户5消耗 ─────────────────────────────────────────────────
    // acc5：预付70000，总额度72100，有效消耗68000（33500+34500）
    // 含税收入 = 70000/72100×68000 = 66019.42，不含税=62282.47，税=3736.95
    const E_taxInc  = round2(70000 / 72100 * 68000);                // 66019.42
    const E_exTax   = round2(E_taxInc / 1.06);                      // 62282.47
    const E_tax     = round2(E_exTax * 0.06);                       // 3736.95

    // (11) 预付入账
    insertAccountingEntry.run('2026-05-08', 'prepay',
      '客户E预付充值70000（账户5）',
      '银行存款', 70000, '预收账款-客户E', 70000,
      rec5, 'bank_receipt'
    );
    // (12) 收入确认（68000有效消耗）
    insertAccountingEntry.run('2026-05-28', 'revenue',
      `客户E账户5消耗68000确认含税收入${E_taxInc}（不含税${E_exTax}+税${E_tax}）`,
      '预收账款-客户E', E_taxInc, '主营业务收入-投流收入', E_exTax,
      con7, 'consumption'
    );
    insertAccountingEntry.run('2026-05-28', 'revenue_tax',
      '客户E账户5收入对应销项税额',
      '主营业务收入', E_tax, '应交税费-销项税额', E_tax,
      con7, 'consumption'
    );
    // (13) 成本确认
    insertAccountingEntry.run('2026-05-28', 'cost',
      '客户E账户5投放成本68000（一代B）',
      '主营业务成本', 68000, '应付账款-一代B', 68000,
      con7, 'consumption'
    );

    // ─── 案例4：客户G封户 ─────────────────────────────────────────────────────
    // acc7：预付40000，总额度41600，全部消耗41600
    // 含税收入 = 40000/41600×41600 = 40000.00，不含税=37735.85，税=2264.15
    const G_taxInc  = round2(40000 / 41600 * 41600);                // 40000.00
    const G_exTax   = round2(G_taxInc / 1.06);                      // 37735.85
    const G_tax     = round2(G_exTax * 0.06);                       // 2264.15

    // (14) 预付入账
    insertAccountingEntry.run('2026-04-01', 'prepay',
      '客户G预付充值40000',
      '银行存款', 40000, '预收账款-客户G', 40000,
      rec6, 'bank_receipt'
    );
    // (15) 收入确认（41600全部消耗）
    insertAccountingEntry.run('2026-05-05', 'revenue',
      `客户G全部消耗41600确认含税收入${G_taxInc}（不含税${G_exTax}+税${G_tax}）`,
      '预收账款-客户G', G_taxInc, '主营业务收入-投流收入', G_exTax,
      con9, 'consumption'
    );
    insertAccountingEntry.run('2026-05-05', 'revenue_tax',
      '客户G收入对应销项税额',
      '主营业务收入', G_tax, '应交税费-销项税额', G_tax,
      con9, 'consumption'
    );
    // (16) 成本确认
    insertAccountingEntry.run('2026-05-05', 'cost',
      '客户G投放成本41600（一代B）',
      '主营业务成本', 41600, '应付账款-一代B', 41600,
      con9, 'consumption'
    );

  });

  transaction();
  console.log('[Seed] 种子数据插入完成（10个业务案例）');
};

module.exports = { seed };
