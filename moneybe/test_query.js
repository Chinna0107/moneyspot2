const pool = require('./db');
pool.query("SELECT * FROM employee_targets").then(res => {
  console.log(res.rows);
  process.exit(0);
}).catch(err => {
  console.error("Error:", err);
  process.exit(1);
});
