const pool = require('./db');
pool.query("SELECT id, name FROM users").then(res => {
  console.log(res.rows);
  process.exit(0);
});
