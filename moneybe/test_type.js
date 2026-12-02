const pool = require('./db');
pool.query('SELECT pg_typeof(month), pg_typeof(year) FROM employee_targets LIMIT 1').then(res => {
  console.log(res.rows);
  process.exit(0);
});
