-- Accountant role & multi-branch support
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_accountant BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_branches JSONB DEFAULT '[]'::jsonb;

-- Transaction verification columns
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS verification_status VARCHAR(20) DEFAULT 'pending';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS verified_by INTEGER REFERENCES users(id);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS verification_notes TEXT;

-- Accountant daily verification reports
CREATE TABLE IF NOT EXISTS accountant_daily_reports (
  id SERIAL PRIMARY KEY,
  accountant_id INTEGER REFERENCES users(id) NOT NULL,
  branch VARCHAR(120) NOT NULL,
  report_date DATE NOT NULL DEFAULT CURRENT_DATE,
  total_transactions INTEGER DEFAULT 0,
  verified_count INTEGER DEFAULT 0,
  missed_count INTEGER DEFAULT 0,
  pending_count INTEGER DEFAULT 0,
  verified_amount NUMERIC(14,2) DEFAULT 0,
  missed_amount NUMERIC(14,2) DEFAULT 0,
  opening_balance NUMERIC(14,2) DEFAULT 0,
  closing_balance NUMERIC(14,2) DEFAULT 0,
  notes TEXT,
  submitted_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(accountant_id, branch, report_date)
);
