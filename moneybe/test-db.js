const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function run() {
  const q1 = `
      SELECT t.id, t.cust_name, t.cust_mobile, t.bill_amount, t.bill_due_date, t.created_at, u.name as added_by, t.category, COALESCE(c_totals.total_amount, 0) as customer_total_amount
      FROM transactions t
      JOIN users u ON u.id = t.employee_id
      LEFT JOIN (SELECT customer_id, SUM(amount) as total_amount FROM transactions GROUP BY customer_id) c_totals ON t.customer_id = c_totals.customer_id
      WHERE u.branch = 'Kadapa Main' AND t.bill_due_date IS NOT NULL
      ORDER BY t.bill_due_date ASC
  `;
  try {
    const res = await pool.query(q1);
    console.log("Q1 ROWS:", res.rows.length);
    console.log(res.rows[0]);
  } catch(e) {
    console.error("Q1 ERROR:", e);
  }
  
  const q2 = `
      SELECT cc.id, c.name as cust_name, c.phone as cust_mobile, cc.bank_name, cc.last_4_digits, cc.due_date_day, cc.created_at, COALESCE(c_totals.total_amount, 0) as customer_total_amount,
             (SELECT bill_amount FROM transactions t WHERE t.customer_card_id = cc.id ORDER BY t.created_at DESC LIMIT 1) as last_bill_amount,
             (SELECT u.name FROM transactions t JOIN users u ON u.id = t.employee_id WHERE t.customer_card_id = cc.id ORDER BY t.created_at DESC LIMIT 1) as last_added_by
      FROM customer_cards cc
      JOIN customers c ON c.id = cc.customer_id
      LEFT JOIN (SELECT customer_id, SUM(amount) as total_amount FROM transactions GROUP BY customer_id) c_totals ON c.id = c_totals.customer_id
      WHERE c.branch = 'Kadapa Main'
  `;
  try {
    const res = await pool.query(q2);
    console.log("Q2 ROWS:", res.rows.length);
    console.log(res.rows[0]);
  } catch(e) {
    console.error("Q2 ERROR:", e);
  }
  
  pool.end();
}
run();
