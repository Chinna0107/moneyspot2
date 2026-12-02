const { Pool } = require('pg');
require('dotenv').config();
const pool = new Pool();
pool.query('SELECT * FROM employee_targets').then(res => {
  console.log(res.rows);
  process.exit(0);
}).catch(console.error);
