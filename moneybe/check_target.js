const { Pool } = require('pg');
require('dotenv').config();
const pool = new Pool();
(async () => {
  try {
    const users = await pool.query("SELECT id, name, branch FROM users WHERE name ILIKE '%Chinna%'");
    console.log("Users:", users.rows);
    if(users.rows.length > 0) {
      const u = users.rows[0];
      const targets = await pool.query("SELECT * FROM employee_targets WHERE user_id = $1", [u.id]);
      console.log("Targets for", u.name, ":", targets.rows);
      
      const istNow = new Date(Date.now() + 5.5 * 3600000);
      const month = istNow.getMonth() + 1;
      const year = istNow.getFullYear();
      
      const q = `
        SELECT
          et.target_amount
        FROM employee_targets et
        WHERE et.user_id = $1 AND et.month::integer = $2::integer AND et.year::integer = $3::integer
      `;
      const res = await pool.query(q, [u.id, month, year]);
      console.log("Current month query result:", res.rows);
    }
  } catch(e) {
    console.error(e);
  } finally {
    process.exit(0);
  }
})();
