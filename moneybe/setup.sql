-- ============================================
-- MoneySpot DB Setup — Single Users Table
-- Run this once in your Neon DB
-- ============================================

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
  ('Ananthapur', 'Ananthapur'),
  ('BANGALORE', 'Bangalore')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS users (
  id              SERIAL PRIMARY KEY,
  name            VARCHAR(255) NOT NULL,
  email           VARCHAR(255) UNIQUE NOT NULL,
  mobile          VARCHAR(10),
  pan             VARCHAR(10),
  aadhar          VARCHAR(12),
  password_hash   TEXT NOT NULL,
  mpin_hash       TEXT NOT NULL,
  is_employee     BOOLEAN DEFAULT FALSE,
  is_admin        BOOLEAN DEFAULT FALSE,
  is_superadmin   BOOLEAN DEFAULT FALSE,
  is_active       BOOLEAN DEFAULT TRUE,
  coins           INTEGER DEFAULT 0,
  branch          VARCHAR(255),
  role            VARCHAR(100),
  pan_img_url     TEXT,
  aadhar_img_url  TEXT,
  docx_url        TEXT,
  resume_url      TEXT,
  photo_url       TEXT,
  created_at      TIMESTAMP DEFAULT NOW()
);

-- Index for fast lookups
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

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

CREATE TABLE IF NOT EXISTS customers (
  id                 SERIAL PRIMARY KEY,
  name               VARCHAR(255) NOT NULL,
  email              VARCHAR(255) UNIQUE NOT NULL,
  phone              VARCHAR(10),
  pan                VARCHAR(10),
  aadhar             VARCHAR(12),
  acc_number         VARCHAR(50),
  aadhar_img_url     TEXT,
  pan_img_url        TEXT,
  card_front_img_url TEXT,
  branch             VARCHAR(255),
  status             VARCHAR(20) DEFAULT 'pending',
  referral_name      VARCHAR(255),
  referral_phone     VARCHAR(10),
  added_by           INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_by        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at        TIMESTAMP,
  coins              INTEGER DEFAULT 0,
  coins_redeemed     INTEGER DEFAULT 0,
  pan_verified       BOOLEAN DEFAULT false,
  aadhar_verified    BOOLEAN DEFAULT false,
  bank_verified      BOOLEAN DEFAULT false,
  created_at         TIMESTAMP DEFAULT NOW()
);

-- Indexes for customers
CREATE INDEX IF NOT EXISTS idx_customers_added_by ON customers(added_by);
CREATE INDEX IF NOT EXISTS idx_customers_status ON customers(status);
CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
CREATE INDEX IF NOT EXISTS idx_customers_pan ON customers(pan);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);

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
  is_edited       BOOLEAN DEFAULT FALSE,
  edited_at       TIMESTAMP,
  edited_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMP DEFAULT NOW()
);

-- Charges: Card Withdrawal (branch + platform + card_type)
CREATE TABLE IF NOT EXISTS charges_card_withdrawal (
  id            SERIAL PRIMARY KEY,
  branch        VARCHAR(255) NOT NULL,
  platform      VARCHAR(255) NOT NULL,
  card_type     VARCHAR(255) NOT NULL DEFAULT '',
  customer_rate NUMERIC(5,2) DEFAULT 0,
  platform_rate NUMERIC(5,2) DEFAULT 0,
  is_active     BOOLEAN DEFAULT TRUE,
  created_at    TIMESTAMP DEFAULT NOW(),
  UNIQUE(branch, platform, card_type)
);

-- Charges: Bill Pay + Withdrawal (branch + platform + card_type)
CREATE TABLE IF NOT EXISTS charges_bill_withdrawal (
  id            SERIAL PRIMARY KEY,
  branch        VARCHAR(255) NOT NULL,
  platform      VARCHAR(255) NOT NULL,
  card_type     VARCHAR(255) NOT NULL DEFAULT '',
  customer_rate NUMERIC(5,2) DEFAULT 0,
  platform_rate NUMERIC(5,2) DEFAULT 0,
  is_active     BOOLEAN DEFAULT TRUE,
  created_at    TIMESTAMP DEFAULT NOW(),
  UNIQUE(branch, platform, card_type)
);

-- Charges: Money Transfer DMT (branch + platform)
CREATE TABLE IF NOT EXISTS charges_dmt (
  id            SERIAL PRIMARY KEY,
  branch        VARCHAR(255) NOT NULL,
  platform      VARCHAR(255) NOT NULL,
  customer_rate NUMERIC(5,2) DEFAULT 0,
  platform_rate NUMERIC(5,2) DEFAULT 0,
  is_active     BOOLEAN DEFAULT TRUE,
  created_at    TIMESTAMP DEFAULT NOW(),
  UNIQUE(branch, platform)
);

-- Charges: AEPS (branch + platform)
CREATE TABLE IF NOT EXISTS charges_aeps (
  id            SERIAL PRIMARY KEY,
  branch        VARCHAR(255) NOT NULL,
  platform      VARCHAR(255) NOT NULL,
  customer_rate NUMERIC(5,2) DEFAULT 0,
  platform_rate NUMERIC(5,2) DEFAULT 0,
  is_active     BOOLEAN DEFAULT TRUE,
  created_at    TIMESTAMP DEFAULT NOW(),
  UNIQUE(branch, platform)
);

-- Charges: Only Bill Payment (branch + platform)
CREATE TABLE IF NOT EXISTS charges_only_bill (
  id            SERIAL PRIMARY KEY,
  branch        VARCHAR(255) NOT NULL,
  platform      VARCHAR(255) NOT NULL,
  customer_rate NUMERIC(5,2) DEFAULT 0,
  platform_rate NUMERIC(5,2) DEFAULT 0,
  is_active     BOOLEAN DEFAULT TRUE,
  created_at    TIMESTAMP DEFAULT NOW(),
  UNIQUE(branch, platform)
);
CREATE INDEX IF NOT EXISTS idx_txn_employee ON transactions(employee_id);
CREATE INDEX IF NOT EXISTS idx_txn_date ON transactions(created_at);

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

CREATE TABLE IF NOT EXISTS wallets (
  id         SERIAL PRIMARY KEY,
  branch     VARCHAR(255) NOT NULL,
  name       VARCHAR(255) NOT NULL,
  balance    NUMERIC(14,2) DEFAULT 0,
  is_active  BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(branch, name)
);

CREATE TABLE IF NOT EXISTS ledger (
  id          SERIAL PRIMARY KEY,
  branch      VARCHAR(255) NOT NULL,
  wallet_id   INTEGER REFERENCES wallets(id) ON DELETE SET NULL,
  wallet_name VARCHAR(255),
  type        VARCHAR(10) NOT NULL CHECK (type IN ('credit','debit','Credit','Debit')),
  amount      NUMERIC(14,2) NOT NULL,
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
