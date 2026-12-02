const pool = require('./db');
pool.query("SELECT id, name, username, branch, is_employee, is_admin FROM users WHERE name='Chinna'").then(res => {
  console.log(res.rows);
  process.exit(0);
});
