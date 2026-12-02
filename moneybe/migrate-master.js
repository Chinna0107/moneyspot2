const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function migrate() {
  try {
    // 1. Add columns to users
    await pool.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS salary numeric DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS joining_date date DEFAULT CURRENT_DATE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS employment_status varchar(50) DEFAULT 'Active';
    `);
    console.log("Added columns to users table.");

    // 2. Create employee_salary_history
    await pool.query(`
      CREATE TABLE IF NOT EXISTS employee_salary_history (
        id SERIAL PRIMARY KEY,
        user_id int REFERENCES users(id),
        old_salary numeric,
        new_salary numeric,
        effective_date date,
        updated_by int REFERENCES users(id),
        created_at timestamp default current_timestamp
      );
    `);
    console.log("Created employee_salary_history table.");

    // 3. Create employee_role_history
    await pool.query(`
      CREATE TABLE IF NOT EXISTS employee_role_history (
        id SERIAL PRIMARY KEY,
        user_id int REFERENCES users(id),
        old_role varchar,
        new_role varchar,
        effective_date date,
        updated_by int REFERENCES users(id),
        created_at timestamp default current_timestamp
      );
    `);
    console.log("Created employee_role_history table.");
    
  } catch(e) {
    console.error("Migration Error:", e);
  } finally {
    pool.end();
  }
}

migrate();
