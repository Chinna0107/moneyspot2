-- ============================================
-- Add coins field to customers table
-- ============================================

-- Add coins column to customers table if it doesn't exist
ALTER TABLE customers ADD COLUMN IF NOT EXISTS coins INTEGER DEFAULT 0;

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_customers_coins ON customers(coins);

COMMIT;
