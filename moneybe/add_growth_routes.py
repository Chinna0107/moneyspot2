import re

with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'r') as f:
    content = f.read()

# Replace the module.exports = router at the end with the new routes
end_marker = "module.exports = router"

new_routes = """
// ── Growth / Degrowth (SuperAdmin) ────────────────────────────
router.get('/growth/superadmin', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const { month, year } = req.query;
    if (!month || !year) return res.status(400).json({ error: 'Month and year are required' });
    
    let currentMonth = parseInt(month);
    let currentYear = parseInt(year);
    let prevMonth = currentMonth - 1;
    let prevYear = currentYear;
    if (prevMonth === 0) { prevMonth = 12; prevYear -= 1; }

    const q = `
      SELECT 
        b.id as branch_id, b.name as branch_name,
        COALESCE(SUM(t.amount) FILTER (WHERE EXTRACT(MONTH FROM t.created_at) = $1 AND EXTRACT(YEAR FROM t.created_at) = $2), 0) as current_month_vol,
        COALESCE(SUM(t.amount) FILTER (WHERE EXTRACT(MONTH FROM t.created_at) = $3 AND EXTRACT(YEAR FROM t.created_at) = $4), 0) as prev_month_vol
      FROM branches b
      LEFT JOIN transactions t ON t.branch_id = b.id AND t.status = 'SUCCESS'
      GROUP BY b.id, b.name
    `;
    const r = await pool.query(q, [currentMonth, currentYear, prevMonth, prevYear]);
    res.json(r.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Growth / Degrowth (Admin) ─────────────────────────────────
router.get('/growth/admin', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const { month, year } = req.query;
    if (!month || !year) return res.status(400).json({ error: 'Month and year are required' });
    if (!req.user.branch) return res.status(400).json({ error: 'Admin has no branch assigned' });
    
    let currentMonth = parseInt(month);
    let currentYear = parseInt(year);
    let prevMonth = currentMonth - 1;
    let prevYear = currentYear;
    if (prevMonth === 0) { prevMonth = 12; prevYear -= 1; }

    const branchId = req.user.branch;

    const q = `
      SELECT 
        u.id as user_id, u.name as employee_name,
        COALESCE(SUM(t.amount) FILTER (WHERE EXTRACT(MONTH FROM t.created_at) = $1 AND EXTRACT(YEAR FROM t.created_at) = $2), 0) as current_month_vol,
        COALESCE(SUM(t.amount) FILTER (WHERE EXTRACT(MONTH FROM t.created_at) = $3 AND EXTRACT(YEAR FROM t.created_at) = $4), 0) as prev_month_vol
      FROM users u
      LEFT JOIN transactions t ON t.user_id = u.id AND t.status = 'SUCCESS'
      WHERE u.branch = $5 AND u.is_employee = true
      GROUP BY u.id, u.name
    `;
    const r = await pool.query(q, [currentMonth, currentYear, prevMonth, prevYear, branchId]);
    res.json(r.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Targets (Admin) ───────────────────────────────────────────
router.get('/targets', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const { month, year } = req.query;
    if (!month || !year) return res.status(400).json({ error: 'Month and year are required' });
    if (!req.user.branch) return res.status(400).json({ error: 'Admin has no branch assigned' });
    
    const r = await pool.query(`
      SELECT et.*, u.name as employee_name
      FROM employee_targets et
      JOIN users u ON u.id = et.user_id
      WHERE et.branch_id = $1 AND et.month = $2 AND et.year = $3
    `, [req.user.branch, month, year]);
    res.json(r.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/targets', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const { user_id, month, year, target_amount } = req.body;
    if (!user_id || !month || !year || target_amount === undefined) 
      return res.status(400).json({ error: 'Missing required fields' });
    if (!req.user.branch) return res.status(400).json({ error: 'Admin has no branch assigned' });

    // Ensure the target user actually belongs to this admin's branch
    const uCheck = await pool.query('SELECT branch FROM users WHERE id=$1 AND is_employee=true', [user_id]);
    if (!uCheck.rows.length || uCheck.rows[0].branch !== req.user.branch) {
      return res.status(403).json({ error: 'User does not exist or belongs to another branch' });
    }

    const q = `
      INSERT INTO employee_targets (user_id, branch_id, month, year, target_amount, updated_at)
      VALUES ($1, $2, $3, $4, $5, NOW())
      ON CONFLICT (user_id, month, year) 
      DO UPDATE SET target_amount = $5, updated_at = NOW()
      RETURNING *
    `;
    const r = await pool.query(q, [user_id, req.user.branch, month, year, target_amount]);
    res.json(r.rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Target Tracker (Employee) ─────────────────────────────────
router.get('/employee/target', authMiddleware, requireRole('is_employee'), async (req, res) => {
  try {
    const istNow   = new Date(Date.now() + 5.5 * 3600000);
    const month = istNow.getMonth() + 1;
    const year = istNow.getFullYear();
    const userId = req.user.id;

    const q = `
      SELECT 
        et.target_amount,
        (SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE user_id = $1 AND status = 'SUCCESS' AND EXTRACT(MONTH FROM created_at) = $2 AND EXTRACT(YEAR FROM created_at) = $3) as achieved_amount
      FROM employee_targets et
      WHERE et.user_id = $1 AND et.month = $2 AND et.year = $3
    `;
    const r = await pool.query(q, [userId, month, year]);
    
    if (!r.rows.length) {
      // Return 0s if no target is set
      const achievedR = await pool.query(`SELECT COALESCE(SUM(amount), 0) as achieved_amount FROM transactions WHERE user_id = $1 AND status = 'SUCCESS' AND EXTRACT(MONTH FROM created_at) = $2 AND EXTRACT(YEAR FROM created_at) = $3`, [userId, month, year]);
      return res.json({ target_amount: 0, achieved_amount: achievedR.rows[0].achieved_amount });
    }
    res.json(r.rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router
"""

new_content = content.replace(end_marker, new_routes)

with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'w') as f:
    f.write(new_content)

print("dashboard.js updated successfully")
