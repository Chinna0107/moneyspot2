-- ============================================================
-- MoneySpot — Full DB Setup (new account, run once)
-- ============================================================

-- ── Branches ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS branches (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(255) UNIQUE NOT NULL,
  city       VARCHAR(255),
  manager    VARCHAR(255),
  address    TEXT,
  is_active  BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW()
);
INSERT INTO branches (name, city) VALUES
  ('Kadapa Main', 'Kadapa'),
  ('Ananthapur',  'Ananthapur'),
  ('Bangalore HSR','Bangalore')
ON CONFLICT (name) DO NOTHING;

-- ── Users ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(255) NOT NULL,
  email         VARCHAR(255) UNIQUE NOT NULL,
  mobile        VARCHAR(10),
  pan           VARCHAR(10),
  aadhar        VARCHAR(12),
  password_hash TEXT NOT NULL,
  mpin_hash     TEXT NOT NULL,
  is_employee   BOOLEAN DEFAULT FALSE,
  is_admin      BOOLEAN DEFAULT FALSE,
  is_superadmin BOOLEAN DEFAULT FALSE,
  is_active     BOOLEAN DEFAULT TRUE,
  coins         INTEGER DEFAULT 0,
  branch        VARCHAR(255),
  role          VARCHAR(100),
  created_at    TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- ── Attendance ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS attendance (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,
  date         DATE NOT NULL,
  check_in     VARCHAR(5),
  check_out    VARCHAR(5),
  minutes      INTEGER DEFAULT 0,
  coins_earned INTEGER DEFAULT 0,
  status       VARCHAR(20) DEFAULT 'Present',
  created_at   TIMESTAMP DEFAULT NOW(),
  UNIQUE(user_id, date)
);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);
CREATE INDEX IF NOT EXISTS idx_attendance_user ON attendance(user_id);

-- ── Master lookup tables ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS platforms (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(255) UNIQUE NOT NULL,
  is_active  BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW()
);
INSERT INTO platforms (name) VALUES
  ('Bankit'),('Finkeda'),('NTAR'),('N1PAY'),('IN1'),('FT1')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS banks (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(255) UNIQUE NOT NULL,
  is_active  BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW()
);
INSERT INTO banks (name) VALUES
  ('SBI'),('HDFC'),('ICICI'),('YES Bank'),('RBL'),('IDFC'),('IndusInd')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS cards (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(255) UNIQUE NOT NULL,
  charge     NUMERIC(5,2) DEFAULT 0,
  is_active  BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW()
);
INSERT INTO cards (name, charge) VALUES
  ('Visa',1.5),('RuPay',0.8),('Mastercard',1.5),('Amex',2.0)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS categories (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(255) UNIQUE NOT NULL,
  is_active  BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW()
);
INSERT INTO categories (name) VALUES
  ('Travel'),('Insurance'),('Grocery'),('Furniture')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS service_types (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(255) UNIQUE NOT NULL,
  is_active  BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW()
);
INSERT INTO service_types (name) VALUES
  ('Card Withdrawal'),('Bill Pay + Withdrawal'),('Only Bill Payment'),
  ('Money Transfer (DMT)'),('AEPS')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS payment_modes (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(255) UNIQUE NOT NULL,
  is_active  BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW()
);
INSERT INTO payment_modes (name) VALUES
  ('Cash'),('UPI'),('Card'),('Net Banking'),('Cheque'),('RTGS/NEFT')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS receive_modes (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(255) UNIQUE NOT NULL,
  is_active  BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW()
);
INSERT INTO receive_modes (name) VALUES
  ('Cash'),('Bank Transfer'),('UPI'),('Cheque'),('Online')
ON CONFLICT (name) DO NOTHING;

-- ── Customers ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS customers (
  id                SERIAL PRIMARY KEY,
  name              VARCHAR(255) NOT NULL,
  email             VARCHAR(255) UNIQUE NOT NULL,
  phone             VARCHAR(10),
  pan               VARCHAR(10),
  aadhar            VARCHAR(12),
  acc_number        VARCHAR(50),
  aadhar_img_url    TEXT,
  pan_img_url       TEXT,
  card_front_img_url TEXT,
  branch            VARCHAR(255),
  status            VARCHAR(20) DEFAULT 'pending',
  tag               VARCHAR(50) DEFAULT NULL,
  coins             INTEGER DEFAULT 0,
  referral_name     VARCHAR(255),
  referral_phone    VARCHAR(10),
  added_by          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at       TIMESTAMP,
  pan_verified       BOOLEAN DEFAULT false,
  aadhar_verified    BOOLEAN DEFAULT false,
  bank_verified      BOOLEAN DEFAULT false,
  created_at        TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customers_added_by ON customers(added_by);
CREATE INDEX IF NOT EXISTS idx_customers_status   ON customers(status);
CREATE INDEX IF NOT EXISTS idx_customers_email    ON customers(email);
CREATE INDEX IF NOT EXISTS idx_customers_pan      ON customers(pan);
CREATE INDEX IF NOT EXISTS idx_customers_phone    ON customers(phone);

-- ── Wallets ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wallets (
  id          SERIAL PRIMARY KEY,
  branch      VARCHAR(255) NOT NULL,
  name        VARCHAR(255) NOT NULL,
  balance     NUMERIC(14,2) DEFAULT 0,
  platform    VARCHAR(255),
  wallet_type VARCHAR(20) DEFAULT 'platform',
  is_active   BOOLEAN DEFAULT TRUE,
  created_at  TIMESTAMP DEFAULT NOW(),
  UNIQUE(branch, name)
);
CREATE INDEX IF NOT EXISTS idx_wallets_branch_platform ON wallets(branch, platform);

-- ── Ledger ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ledger (
  id          SERIAL PRIMARY KEY,
  branch      VARCHAR(255) NOT NULL,
  type        VARCHAR(10)  NOT NULL CHECK (type IN ('credit','debit','Credit','Debit')),
  amount      NUMERIC(14,2) NOT NULL,
  wallet      VARCHAR(255),
  wallet_id   INTEGER REFERENCES wallets(id) ON DELETE SET NULL,
  wallet_name VARCHAR(255),
  balance     NUMERIC(14,2) DEFAULT 0,
  remarks     TEXT,
  ref_type    VARCHAR(50),
  ref_id      INTEGER,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ledger_branch    ON ledger(branch);
CREATE INDEX IF NOT EXISTS idx_ledger_date      ON ledger(created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_wallet_id ON ledger(wallet_id);
CREATE INDEX IF NOT EXISTS idx_ledger_ref_id    ON ledger(ref_id);

-- ── Transactions ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS transactions (
  id              SERIAL PRIMARY KEY,
  employee_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  customer_id     INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  platform        VARCHAR(255),
  bank            VARCHAR(255),
  card            VARCHAR(255),
  category        VARCHAR(255),
  service_type    VARCHAR(255),
  amount          NUMERIC(12,2) NOT NULL,
  commission_pct  NUMERIC(5,2) DEFAULT 0,
  charge_pct      NUMERIC(5,2) DEFAULT 0,
  profit          NUMERIC(12,2) DEFAULT 0,
  note            TEXT,
  cust_name       VARCHAR(255),
  cust_pan        VARCHAR(10),
  cust_aadhar     VARCHAR(12),
  cust_mobile     VARCHAR(10),
  card_bank       VARCHAR(255),
  card_last4      VARCHAR(4),
  payment_mode    VARCHAR(50),
  charges_pct     NUMERIC(5,2) DEFAULT 0,
  charges_amount  NUMERIC(12,2) DEFAULT 0,
  settled_amount  NUMERIC(12,2) DEFAULT 0,
  bill_platform   VARCHAR(255),
  bill_amount     NUMERIC(12,2) DEFAULT 0,
  bill_remaining  NUMERIC(12,2) DEFAULT 0,
  total_collected NUMERIC(12,2) DEFAULT 0,
  received_mode   VARCHAR(50),
  acc_no          VARCHAR(50),
  wallet_inflow   NUMERIC(12,2) DEFAULT 0,
  wallet_outflow  NUMERIC(12,2) DEFAULT 0,
  platform_charge NUMERIC(12,2) DEFAULT 0,
  wallet_id       INTEGER REFERENCES wallets(id) ON DELETE SET NULL,
  is_edited       BOOLEAN DEFAULT FALSE,
  edited_at       TIMESTAMP,
  edited_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_txn_employee ON transactions(employee_id);
CREATE INDEX IF NOT EXISTS idx_txn_date     ON transactions(created_at);
CREATE INDEX IF NOT EXISTS idx_txn_wallet   ON transactions(wallet_id);

-- ── Master Charges ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS master_charges (
  id            SERIAL PRIMARY KEY,
  branch        VARCHAR(255) NOT NULL,
  service_type  VARCHAR(255) NOT NULL,
  platform      VARCHAR(255) NOT NULL,
  card_type     VARCHAR(255) NOT NULL,
  customer_rate NUMERIC(5,2) DEFAULT 0,
  platform_rate NUMERIC(5,2) DEFAULT 0,
  is_active     BOOLEAN DEFAULT TRUE,
  created_at    TIMESTAMP DEFAULT NOW(),
  UNIQUE(branch, service_type, platform, card_type)
);
CREATE INDEX IF NOT EXISTS idx_master_charges_branch   ON master_charges(branch);
CREATE INDEX IF NOT EXISTS idx_master_charges_service  ON master_charges(service_type);
CREATE INDEX IF NOT EXISTS idx_master_charges_platform ON master_charges(platform);
CREATE INDEX IF NOT EXISTS idx_master_charges_card     ON master_charges(card_type);
CREATE INDEX IF NOT EXISTS idx_master_charges_active   ON master_charges(is_active);

-- ── Expenses ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS expenses (
  id         SERIAL PRIMARY KEY,
  branch     VARCHAR(255) NOT NULL,
  category   VARCHAR(255) NOT NULL,
  amount     NUMERIC(12,2) NOT NULL,
  date       DATE NOT NULL,
  note       TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);

-- ── Settlements ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS settlements (
  id          SERIAL PRIMARY KEY,
  branch      VARCHAR(255) NOT NULL,
  platform    VARCHAR(255) NOT NULL,
  amount      NUMERIC(14,2) NOT NULL,
  status      VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending','received','Pending','Received')),
  note        TEXT,
  settled_at  TIMESTAMP,
  received_at TIMESTAMP,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_settlements_branch ON settlements(branch);
CREATE INDEX IF NOT EXISTS idx_settlements_status ON settlements(status);

-- ── Daily Closing ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS daily_closing (
  id              SERIAL PRIMARY KEY,
  branch          VARCHAR(255) NOT NULL,
  date            DATE NOT NULL,
  opening_balance NUMERIC(14,2) DEFAULT 0,
  inflow          NUMERIC(14,2) DEFAULT 0,
  outflow         NUMERIC(14,2) DEFAULT 0,
  total_inflow    NUMERIC(14,2) DEFAULT 0,
  total_outflow   NUMERIC(14,2) DEFAULT 0,
  closing_balance NUMERIC(14,2) DEFAULT 0,
  closed_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMP DEFAULT NOW(),
  UNIQUE(branch, date)
);
CREATE INDEX IF NOT EXISTS idx_daily_closing_branch ON daily_closing(branch);
CREATE INDEX IF NOT EXISTS idx_daily_closing_date   ON daily_closing(date);

-- ── Leads ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS leads (
  id              SERIAL PRIMARY KEY,
  employee_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  branch          VARCHAR(255),
  cust_name       VARCHAR(255) NOT NULL,
  mobile          VARCHAR(10)  NOT NULL,
  email           VARCHAR(255),
  lead_type       VARCHAR(100) NOT NULL,
  required_amount NUMERIC(12,2) DEFAULT 0,
  company_name    VARCHAR(255),
  job_type        VARCHAR(50),
  cibil_score     INTEGER,
  location        VARCHAR(255),
  remarks         TEXT,
  aadhar_url      TEXT,
  pan_url         TEXT,
  bank_stmt_url   TEXT,
  payslip_url     TEXT,
  status          VARCHAR(20) DEFAULT 'new',
  assigned_to     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  followup_date   DATE,
  converted_value NUMERIC(12,2) DEFAULT 0,
  created_at      TIMESTAMP DEFAULT NOW(),
  updated_at      TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_leads_employee ON leads(employee_id);
CREATE INDEX IF NOT EXISTS idx_leads_status   ON leads(status);
CREATE INDEX IF NOT EXISTS idx_leads_branch   ON leads(branch);
CREATE INDEX IF NOT EXISTS idx_leads_created  ON leads(created_at);

-- ── Coin Transactions ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS coin_transactions (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
  coins      INTEGER NOT NULL,
  type       VARCHAR(10) NOT NULL CHECK (type IN ('earn','redeem')),
  remarks    TEXT,
  ref_id     INTEGER,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_coin_txns_user ON coin_transactions(user_id);

-- ── Fraud List ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fraud_list (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(255) NOT NULL,
  mobile     VARCHAR(10)  NOT NULL,
  reason     TEXT,
  added_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fraud_mobile ON fraud_list(mobile);

-- ── Visitors ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS visitors (
  id         SERIAL PRIMARY KEY,
  visitor_id VARCHAR(255) NOT NULL,
  visited_at TIMESTAMP DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_visitors_unique_day
  ON visitors (visitor_id, DATE(visited_at + INTERVAL '5 hours 30 minutes'));
CREATE INDEX IF NOT EXISTS idx_visitors_date ON visitors(visited_at);
