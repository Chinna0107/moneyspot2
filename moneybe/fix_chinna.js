const pool = require('./db');
(async () => {
  try {
    await pool.query(`
      INSERT INTO employee_targets (user_id, branch, month, year, target_amount, updated_at)
      SELECT 28, branch, month, year, target_amount, NOW()
      FROM employee_targets
      WHERE user_id = 5
      ON CONFLICT (user_id, month, year) DO UPDATE SET target_amount = EXCLUDED.target_amount
    `);
    console.log("Copied targets from user 5 to 28");
  } catch(e) { console.error(e); }
  process.exit(0);
})();
