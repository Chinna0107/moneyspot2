/**
 * Idempotent database schema initializer for fresh local PostgreSQL on EC2.
 * Usage: npm run db:init
 */
const fs = require('fs')
const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '..', '.env') })
const pool = require('../db')

const SQL_FILES = [
  'full_setup.sql',
  'migration.sql',
  'migration_fix.sql',
  'customer_cards_migration.sql',
  'migration_branch_transfers.sql',
  'migration_customer_address.sql',
  'migration_customer_coins.sql',
  'migration_expenses_created_by.sql',
  'migration_leads.sql',
  'migration_wallets.sql',
]

const EXTRA_SCHEMA_SQL = `
  -- Extra columns on users
  ALTER TABLE users ADD COLUMN IF NOT EXISTS pan_img_url TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS aadhar_img_url TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS docx_url TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS resume_url TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS photo_url TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '{}'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS salary NUMERIC DEFAULT 0;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS joining_date DATE DEFAULT CURRENT_DATE;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS employment_status VARCHAR(50) DEFAULT 'Active';

  -- Extra columns on customers
  ALTER TABLE customers ADD COLUMN IF NOT EXISTS source VARCHAR(255);
  ALTER TABLE customers ADD COLUMN IF NOT EXISTS profile_image_url TEXT;
  ALTER TABLE customers ADD COLUMN IF NOT EXISTS aadhar_linked_mobile VARCHAR(20);
  ALTER TABLE customers ADD COLUMN IF NOT EXISTS dob VARCHAR(50);
  ALTER TABLE customers ADD COLUMN IF NOT EXISTS father_name VARCHAR(255);
  ALTER TABLE customers ADD COLUMN IF NOT EXISTS care_of VARCHAR(255);
  ALTER TABLE customers ADD COLUMN IF NOT EXISTS cibil_score INTEGER;
  ALTER TABLE customers ADD COLUMN IF NOT EXISTS account_number VARCHAR(50);
  ALTER TABLE customers ADD COLUMN IF NOT EXISTS ifsc_code VARCHAR(30);
  ALTER TABLE customers ADD COLUMN IF NOT EXISTS coins_redeemed INTEGER DEFAULT 0;
  ALTER TABLE customers ADD COLUMN IF NOT EXISTS address TEXT;

  -- Pending payments & collections
  CREATE TABLE IF NOT EXISTS pending_payments (
    id SERIAL PRIMARY KEY,
    branch VARCHAR(100),
    employee_id INTEGER REFERENCES users(id),
    customer_id INTEGER,
    cust_name VARCHAR(100),
    cust_mobile VARCHAR(20),
    pending_amount NUMERIC(10, 2),
    reason TEXT,
    card_number VARCHAR(10),
    status VARCHAR(20) DEFAULT 'Pending',
    total_paid NUMERIC DEFAULT 0,
    priority VARCHAR(10) DEFAULT 'P4',
    customer_tier VARCHAR(50),
    next_follow_up_date TIMESTAMP WITHOUT TIME ZONE,
    ptp_date DATE,
    ptp_amount NUMERIC,
    is_vip BOOLEAN DEFAULT false,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS payment_recoveries (
    id SERIAL PRIMARY KEY,
    pending_payment_id INTEGER REFERENCES pending_payments(id) ON DELETE CASCADE,
    amount NUMERIC NOT NULL,
    payment_mode VARCHAR(50) DEFAULT 'Cash',
    payment_date TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    reference_note TEXT,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS follow_up_logs (
    id SERIAL PRIMARY KEY,
    pending_payment_id INTEGER REFERENCES pending_payments(id) ON DELETE CASCADE,
    contact_mode VARCHAR(50),
    customer_response TEXT,
    next_follow_up_date TIMESTAMP WITHOUT TIME ZONE,
    handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS pending_audit_logs (
    id SERIAL PRIMARY KEY,
    pending_payment_id INTEGER REFERENCES pending_payments(id) ON DELETE CASCADE,
    action VARCHAR(255) NOT NULL,
    old_value TEXT,
    new_value TEXT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
  );

  -- Employee targets & history
  CREATE TABLE IF NOT EXISTS employee_targets (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    branch VARCHAR(255),
    month INTEGER NOT NULL,
    year INTEGER NOT NULL,
    daily_target NUMERIC(14, 2) DEFAULT 0,
    weekly_target NUMERIC(14, 2) DEFAULT 0,
    target_amount NUMERIC(14, 2) DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(user_id, month, year)
  );

  CREATE TABLE IF NOT EXISTS employee_salary_history (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    old_salary NUMERIC,
    new_salary NUMERIC,
    effective_date DATE,
    updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS employee_role_history (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    old_role VARCHAR,
    new_role VARCHAR,
    effective_date DATE,
    updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  -- Extra columns on transactions
  ALTER TABLE transactions ADD COLUMN IF NOT EXISTS bill_due_date DATE;

  -- Performance indexes for fast local PostgreSQL dashboard queries
  CREATE INDEX IF NOT EXISTS idx_txn_emp_created ON transactions(employee_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_txn_customer_id ON transactions(customer_id);
  CREATE INDEX IF NOT EXISTS idx_customers_added_by_created ON customers(added_by, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_customers_created_desc ON customers(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_customers_status_created ON customers(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_customers_branch ON customers(branch);
  CREATE INDEX IF NOT EXISTS idx_customers_branch_created ON customers(branch, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_customers_status_branch ON customers(status, branch, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_users_branch ON users(branch);
  CREATE INDEX IF NOT EXISTS idx_users_role_flags ON users(is_employee, is_active, branch);
  CREATE INDEX IF NOT EXISTS idx_attendance_user_date ON attendance(user_id, date);
  CREATE INDEX IF NOT EXISTS idx_employee_targets_lookup ON employee_targets(user_id, year, month);
  CREATE INDEX IF NOT EXISTS idx_pending_payments_branch_created ON pending_payments(branch, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_customer_cards_customer_id ON customer_cards(customer_id);
  CREATE INDEX IF NOT EXISTS idx_ledger_wallet_created ON ledger(wallet_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_ledger_branch_created ON ledger(branch, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_expenses_branch_date ON expenses(branch, date DESC);
  CREATE INDEX IF NOT EXISTS idx_leads_emp_created ON leads(employee_id, created_at DESC);

  -- Assignments & tests
  CREATE TABLE IF NOT EXISTS assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(255) NOT NULL,
    description TEXT DEFAULT '',
    time_limit_minutes INTEGER DEFAULT 30,
    assigned_to INTEGER[] DEFAULT '{}',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS assignment_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id UUID REFERENCES assignments(id) ON DELETE CASCADE,
    question_text TEXT NOT NULL,
    options JSONB NOT NULL DEFAULT '[]'::jsonb,
    correct_option_index INTEGER NOT NULL DEFAULT 0,
    marks INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS assignment_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id UUID REFERENCES assignments(id) ON DELETE CASCADE,
    employee_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    score INTEGER DEFAULT 0,
    total_questions INTEGER DEFAULT 0,
    total_marks INTEGER DEFAULT 0,
    cheated BOOLEAN DEFAULT FALSE,
    answers JSONB DEFAULT '{}'::jsonb,
    submitted_at TIMESTAMP DEFAULT NOW()
  );
`

async function initDb() {
  const rootDir = path.join(__dirname, '..')
  try {
    await pool.query('SELECT 1')
    console.log('✅ Connected to PostgreSQL')

    for (const file of SQL_FILES) {
      const filePath = path.join(rootDir, file)
      if (!fs.existsSync(filePath)) continue
      const sql = fs.readFileSync(filePath, 'utf8')
      await pool.query(sql)
      console.log(`✅ Applied ${file}`)
    }

    await pool.query(EXTRA_SCHEMA_SQL)
    console.log('✅ Verified extra tables & columns')
    console.log('🎉 Local PostgreSQL database initialization complete')
  } catch (err) {
    console.error('❌ Database initialization failed:', err.message)
    process.exitCode = 1
  } finally {
    await pool.end()
  }
}

initDb()
