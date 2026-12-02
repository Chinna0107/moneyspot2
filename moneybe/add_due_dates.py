with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'r') as f:
    content = f.read()

new_routes = """
// ── Bill Due Dates ──────────────────────────────────────────────
router.get('/bill-due-dates/employee', authMiddleware, requireRole('is_employee'), async (req, res) => {
  try {
    const q = `
      SELECT t.id, t.cust_name, t.cust_mobile, t.bill_amount, t.bill_due_date, t.created_at, u.name as added_by
      FROM transactions t
      JOIN users u ON u.id = t.employee_id
      WHERE u.branch = $1 AND t.bill_due_date IS NOT NULL
      ORDER BY t.bill_due_date ASC
    `;
    const r = await pool.query(q, [req.user.branch]);
    res.json(r.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/bill-due-dates/admin', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const q = `
      SELECT t.id, t.cust_name, t.cust_mobile, t.bill_amount, t.bill_due_date, t.created_at, u.name as added_by
      FROM transactions t
      JOIN users u ON u.id = t.employee_id
      WHERE u.branch = $1 AND t.bill_due_date IS NOT NULL
      ORDER BY t.bill_due_date ASC
    `;
    const r = await pool.query(q, [req.user.branch]);
    res.json(r.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/bill-due-dates/superadmin', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const q = `
      SELECT t.id, t.cust_name, t.cust_mobile, t.bill_amount, t.bill_due_date, t.created_at, u.name as added_by, u.branch
      FROM transactions t
      JOIN users u ON u.id = t.employee_id
      WHERE t.bill_due_date IS NOT NULL
      ORDER BY t.bill_due_date ASC
    `;
    const r = await pool.query(q);
    res.json(r.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});
"""

if 'router.get(\'/bill-due-dates' not in content:
    content = content.replace('module.exports = router', new_routes + '\nmodule.exports = router')
    with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'w') as f:
        f.write(content)
    print("Routes added to dashboard.js")
else:
    print("Routes already exist")
