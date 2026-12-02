-- ============================================================
-- Fix schema mismatches between finance.js and actual DB
-- Run this once in your Neon DB
-- ============================================================

-- 1. ledger: add wallet_id and wallet_name columns (code uses these, DB only had 'wallet')
ALTER TABLE ledger ADD COLUMN IF NOT EXISTS wallet_id   INTEGER REFERENCES wallets(id) ON DELETE SET NULL;
ALTER TABLE ledger ADD COLUMN IF NOT EXISTS wallet_name VARCHAR(255);

-- 2. ledger: fix type check — code inserts lowercase 'credit'/'debit', DB enforced 'Credit'/'Debit'
ALTER TABLE ledger DROP CONSTRAINT IF EXISTS ledger_type_check;
ALTER TABLE ledger ADD CONSTRAINT ledger_type_check CHECK (type IN ('credit','debit','Credit','Debit'));

-- 3. daily_closing: code inserts total_inflow/total_outflow but DB had inflow/outflow
ALTER TABLE daily_closing ADD COLUMN IF NOT EXISTS total_inflow  NUMERIC(14,2) DEFAULT 0;
ALTER TABLE daily_closing ADD COLUMN IF NOT EXISTS total_outflow NUMERIC(14,2) DEFAULT 0;

-- 4. settlements: code uses settled_at but DB had received_at
ALTER TABLE settlements ADD COLUMN IF NOT EXISTS settled_at TIMESTAMP;

-- 5. settlements: fix status check — code uses lowercase 'pending'/'received'
ALTER TABLE settlements DROP CONSTRAINT IF EXISTS settlements_status_check;
ALTER TABLE settlements ADD CONSTRAINT settlements_status_check CHECK (status IN ('pending','received','Pending','Received'));

-- 6. ledger: add ref_id (transaction reference)
ALTER TABLE ledger ADD COLUMN IF NOT EXISTS ref_id INTEGER;

-- 7. Index for wallet_id and ref_id on ledger
CREATE INDEX IF NOT EXISTS idx_ledger_wallet_id ON ledger(wallet_id);
CREATE INDEX IF NOT EXISTS idx_ledger_ref_id    ON ledger(ref_id);

-- Done
