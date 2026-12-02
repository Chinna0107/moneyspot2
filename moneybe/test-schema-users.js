const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function run() {
  try {
    const res = await pool.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'users'
    `);
    console.log(res.rows);
    
    const tables = await pool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_name LIKE '%history%' OR table_name LIKE '%salary%' OR table_name LIKE '%role%'
    `);
    console.log("Related tables:", tables.rows.map(r => r.table_name));
  } catch(e) {
    console.error(e);
  }
  pool.end();
}
run();
