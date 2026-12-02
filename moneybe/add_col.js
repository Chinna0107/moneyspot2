const pool = require('./db');
pool.query('ALTER TABLE transactions ADD COLUMN IF NOT EXISTS bill_due_date DATE').then(() => {
  console.log("Column added");
  process.exit(0);
}).catch(err => {
  console.error("Error:", err);
  process.exit(1);
});
