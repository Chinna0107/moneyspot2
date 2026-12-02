const { Pool } = require('pg');
require('dotenv').config();
const pool = new Pool();
pool.query('ALTER TABLE employee_targets ALTER COLUMN month TYPE integer USING month::integer; ALTER TABLE employee_targets ALTER COLUMN year TYPE integer USING year::integer;')
  .then(() => {
    console.log("Altered successfully");
    process.exit(0);
  })
  .catch(err => {
    console.error(err);
    process.exit(1);
  });
