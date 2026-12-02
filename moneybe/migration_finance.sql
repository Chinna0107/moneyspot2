-- ============================================
-- Financial Control Tables Migration
-- ============================================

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
  id         SERIAL PRIMARY KEY,
  branch     VARCHAR(255) NOT NULL,
  type       VARCHAR(10)  NOT NULL CHECK (type IN ('Credit','Debit')),
  amount     NUMERIC(14,2) NOT NULL,
  wallet     VARCHAR(255),
  balance    NUMERIC(14,2) DEFAULT 0,
  remarks    TEXT,
  ref_type   VARCHAR(50),
  ref_id     INTEGER,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ledger_branch ON ledger(branch);
CREATE INDEX IF NOT EXISTS idx_ledger_date   ON ledger(created_at);

CREATE TABLE IF NOT EXISTS settlements (
  id           SERIAL PRIMARY KEY,
  branch       VARCHAR(255) NOT NULL,
  platform     VARCHAR(255) NOT NULL,
  amount       NUMERIC(14,2) NOT NULL,
  status       VARCHAR(20) DEFAULT 'Pending' CHECK (status IN ('Pending','Received')),
  note         TEXT,
  received_at  TIMESTAMP,
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_settlements_branch  ON settlements(branch);
CREATE INDEX IF NOT EXISTS idx_settlements_status  ON settlements(status);

CREATE TABLE IF NOT EXISTS daily_closing (
  id              SERIAL PRIMARY KEY,
  branch          VARCHAR(255) NOT NULL,
  date            DATE NOT NULL,
  opening_balance NUMERIC(14,2) DEFAULT 0,
  inflow          NUMERIC(14,2) DEFAULT 0,
  outflow         NUMERIC(14,2) DEFAULT 0,
  closing_balance NUMERIC(14,2) DEFAULT 0,
  closed_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMP DEFAULT NOW(),
  UNIQUE(branch, date)
);
CREATE INDEX IF NOT EXISTS idx_daily_closing_branch ON daily_closing(branch);
CREATE INDEX IF NOT EXISTS idx_daily_closing_date   ON daily_closing(date);
