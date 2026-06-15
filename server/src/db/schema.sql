-- 1. 一代主体表
CREATE TABLE IF NOT EXISTS agents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  contact_person TEXT,
  rebate_rate REAL DEFAULT 0,
  payment_term TEXT,
  invoice_requirement TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 2. 客户主体表
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  bindSales TEXT,
  status TEXT DEFAULT 'active',
  created_at TEXT DEFAULT (datetime('now'))
);

-- 3. 客户账户表
CREATE TABLE IF NOT EXISTS customer_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  agent_id INTEGER NOT NULL,
  tiktok_account_id TEXT,
  rebate_rate REAL DEFAULT 0,
  total_credit REAL DEFAULT 0,
  consumed REAL DEFAULT 0,
  remaining_credit REAL DEFAULT 0,
  status TEXT DEFAULT 'active',
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (agent_id) REFERENCES agents(id)
);

-- 4. 合同表
CREATE TABLE IF NOT EXISTS contracts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  account_id INTEGER,
  rebate_rate REAL,
  payment_term TEXT,
  attachment_url TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (customer_id) REFERENCES customers(id)
);

-- 5. 一代总授信表
CREATE TABLE IF NOT EXISTS agent_credits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id INTEGER NOT NULL,
  total_credit REAL NOT NULL,
  used_credit REAL DEFAULT 0,
  remaining_credit REAL DEFAULT 0,
  approval_status TEXT DEFAULT 'pending',
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (agent_id) REFERENCES agents(id)
);

-- 6. 银行收款流水表
CREATE TABLE IF NOT EXISTS bank_receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_date TEXT NOT NULL,
  payer_name TEXT,
  amount REAL NOT NULL,
  bank_ref TEXT,
  claim_status TEXT DEFAULT 'unclaimed',
  claimed_customer_id INTEGER,
  claimed_account_id INTEGER,
  claimed_by TEXT,
  claimed_at TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- 7. 客户账户额度变动表
CREATE TABLE IF NOT EXISTS credit_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  change_type TEXT NOT NULL,
  amount REAL NOT NULL,
  related_doc_id INTEGER,
  related_doc_type TEXT,
  remark TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (account_id) REFERENCES customer_accounts(id)
);

-- 8. 客户消耗明细表
CREATE TABLE IF NOT EXISTS consumptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  consume_date TEXT NOT NULL,
  total_consume REAL DEFAULT 0,
  gift_amount REAL DEFAULT 0,
  valid_consume REAL DEFAULT 0,
  input_method TEXT DEFAULT 'manual',
  reconcile_status TEXT DEFAULT 'pending',
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (account_id) REFERENCES customer_accounts(id)
);

-- 9. 一代账单主表
CREATE TABLE IF NOT EXISTS agent_bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id INTEGER NOT NULL,
  bill_period TEXT NOT NULL,
  total_amount REAL DEFAULT 0,
  matched_amount REAL DEFAULT 0,
  difference REAL DEFAULT 0,
  reconcile_status TEXT DEFAULT 'pending',
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (agent_id) REFERENCES agents(id)
);

-- 10. 一代账单明细表
CREATE TABLE IF NOT EXISTS agent_bill_details (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  matched_consumption_id INTEGER,
  match_difference REAL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (bill_id) REFERENCES agent_bills(id)
);

-- 11. 返点记录表
CREATE TABLE IF NOT EXISTS rebates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rebate_type TEXT NOT NULL,
  related_id INTEGER,
  amount REAL NOT NULL,
  related_consume REAL,
  period TEXT,
  invoice_status TEXT DEFAULT 'pending',
  settlement_status TEXT DEFAULT 'estimated',
  created_at TEXT DEFAULT (datetime('now'))
);

-- 12. 会计凭证表
CREATE TABLE IF NOT EXISTS accounting_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_date TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  description TEXT,
  debit_account TEXT NOT NULL,
  debit_amount REAL NOT NULL,
  credit_account TEXT NOT NULL,
  credit_amount REAL NOT NULL,
  related_doc_id INTEGER,
  related_doc_type TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
