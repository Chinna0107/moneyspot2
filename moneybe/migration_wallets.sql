-- ============================================================
-- Wallet auto-calculation migration
-- Each wallet is linked to a platform + branch
-- On every transaction, inflow/outflow is auto-calculated
-- ============================================================

-- Add platform column to wallets so we know which wallet = which platform
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS platform VARCHAR(255);
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS wallet_type VARCHAR(20) DEFAULT 'platform';
-- wallet_type: 'platform' (Finkeda, Bankit etc), 'cash', 'bank'

-- Add unique constraint to ensure one wallet per branch + platform
-- Add wallet tracking columns to transactions
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS wallet_inflow   NUMERIC(12,2) DEFAULT 0;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS wallet_outflow  NUMERIC(12,2) DEFAULT 0;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS platform_charge NUMERIC(12,2) DEFAULT 0;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS wallet_id       INTEGER REFERENCES wallets(id) ON DELETE SET NULL;

-- Index for wallet lookups
CREATE INDEX IF NOT EXISTS idx_wallets_branch_platform ON wallets(branch, platform);
CREATE INDEX IF NOT EXISTS idx_txn_wallet ON transactions(wallet_id);
