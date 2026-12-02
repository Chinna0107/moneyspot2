const pool = require('./db');
const jwt = require('jsonwebtoken');
require('dotenv').config();

async function test() {
  const users = await pool.query("SELECT * FROM users WHERE name='Chinna'");
  for (let u of users.rows) {
    const token = jwt.sign({ id: u.id, role: u.is_employee ? 'employee' : 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    console.log("Token for", u.id, u.name, ":", token.slice(0, 20) + "...");
    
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
