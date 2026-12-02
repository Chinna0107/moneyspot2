const pool = require('./db.js');

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // 1. Add columns to pending_payments
    await client.query(`
      ALTER TABLE pending_payments 
      ADD COLUMN IF NOT EXISTS total_paid NUMERIC DEFAULT 0,
      ADD COLUMN IF NOT EXISTS priority VARCHAR(10) DEFAULT 'P4',
      ADD COLUMN IF NOT EXISTS customer_tier VARCHAR(50),
      ADD COLUMN IF NOT EXISTS next_follow_up_date TIMESTAMP WITHOUT TIME ZONE,
      ADD COLUMN IF NOT EXISTS ptp_date DATE,
      ADD COLUMN IF NOT EXISTS ptp_amount NUMERIC,
      ADD COLUMN IF NOT EXISTS is_vip BOOLEAN DEFAULT false
    `);
    console.log('Added columns to pending_payments');

    // 2. Create payment_recoveries table
    await client.query(`
      CREATE TABLE IF NOT EXISTS payment_recoveries (
        id SERIAL PRIMARY KEY,
        pending_payment_id INTEGER REFERENCES pending_payments(id) ON DELETE CASCADE,
        amount NUMERIC NOT NULL,
        payment_mode VARCHAR(50) DEFAULT 'Cash',
        payment_date TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reference_note TEXT,
        created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('Created payment_recoveries table');

    // 3. Create follow_up_logs table
    await client.query(`
      CREATE TABLE IF NOT EXISTS follow_up_logs (
        id SERIAL PRIMARY KEY,
        pending_payment_id INTEGER REFERENCES pending_payments(id) ON DELETE CASCADE,
        contact_mode VARCHAR(50),
        customer_response TEXT,
        next_follow_up_date TIMESTAMP WITHOUT TIME ZONE,
        handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('Created follow_up_logs table');

    // 4. Create pending_audit_logs table
    await client.query(`
      CREATE TABLE IF NOT EXISTS pending_audit_logs (
        id SERIAL PRIMARY KEY,
        pending_payment_id INTEGER REFERENCES pending_payments(id) ON DELETE CASCADE,
        action VARCHAR(255) NOT NULL,
        old_value TEXT,
        new_value TEXT,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('Created pending_audit_logs table');

    await client.query('COMMIT');
    console.log('Migration successful');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Migration failed:', err);
  } finally {
    client.release();
    pool.end();
  }
}

migrate();
