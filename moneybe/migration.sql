-- ============================================
-- MoneySpot DB Migration Script
-- Run this to update existing database
-- ============================================

-- Remove commission column from platforms if it exists
ALTER TABLE platforms DROP COLUMN IF EXISTS commission;

-- Remove commission column from service_types if it exists  
ALTER TABLE service_types DROP COLUMN IF EXISTS commission;


-- Add indexes for customers table if they don't exist
CREATE INDEX IF NOT EXISTS idx_customers_added_by ON customers(added_by);
CREATE INDEX IF NOT EXISTS idx_customers_status ON customers(status);
CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
CREATE INDEX IF NOT EXISTS idx_customers_pan ON customers(pan);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);

-- Create master_charges table (replaces old charges table)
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

-- Update any existing transactions to have proper timestamps
UPDATE customers SET created_at = NOW() WHERE created_at > NOW() + INTERVAL '1 day';

COMMIT;

-- Add card_front_img_url to customers
ALTER TABLE customers ADD COLUMN IF NOT EXISTS card_front_img_url TEXT;

-- Add edited tracking to transactions
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS is_edited BOOLEAN DEFAULT FALSE;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS edited_at TIMESTAMP;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS edited_by INTEGER REFERENCES users(id) ON DELETE SET NULL;

-- Referral fields for customers
ALTER TABLE customers ADD COLUMN IF NOT EXISTS referral_name  VARCHAR(255);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS referral_phone VARCHAR(10);

-- Coin transactions table for earn/redeem history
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
