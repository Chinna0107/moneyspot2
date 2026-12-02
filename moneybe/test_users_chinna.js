const pool = require('./db');
pool.query("SELECT id, name, username, is_employee, branch FROM users WHERE name='Chinna'").then(res => {
  console.log(res.rows);
  process.exit(0);
});
