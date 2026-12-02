const pool = require('./db.js');
const fs = require('fs');
const path = require('path');

async function run() {
  try {
    const sql = fs.readFileSync(path.join(__dirname, 'customer_cards_migration.sql'), 'utf8');
    await pool.query(sql);
    console.log('Migration completed successfully.');
  } catch (e) {
    console.error('Migration failed:', e);
  } finally {
    pool.end();
  }
}

run();
