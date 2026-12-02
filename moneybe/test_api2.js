const pool = require('./db');
const jwt = require('jsonwebtoken');
require('dotenv').config();

async function test() {
  const users = await pool.query("SELECT * FROM users WHERE name='Chinna'");
  for (let u of users.rows) {
    // maybe role is just stored as 'employee' or 'admin' or something else in the actual token. Let's look at what login does
    const token = jwt.sign({ id: u.id, is_employee: true, branch: u.branch }, process.env.JWT_SECRET, { expiresIn: '1h' });
    
    try {
      const res = await fetch("http://localhost:3000/dashboard/employee/target", {
        headers: { "Authorization": "Bearer " + token }
      });
      const data = await res.json();
      console.log("Result for user", u.id, ":", data);
    } catch(e) {
      console.error(e);
    }
  }
  process.exit(0);
}
test();
