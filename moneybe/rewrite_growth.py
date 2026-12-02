import re

with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'r') as f:
    content = f.read()

# Extract the content BEFORE the SuperAdmin growth route
start_idx = content.find("// ── Growth / Degrowth (SuperAdmin) ────────────────────────────")
end_idx = content.find("// ── Targets (Admin) ───────────────────────────────────────────")

if start_idx == -1 or end_idx == -1:
    print("Could not find markers")
    exit(1)

new_routes = """// ── Growth / Degrowth (SuperAdmin) ────────────────────────────
router.get('/growth/superadmin', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const { baseMonth, baseYear, compareMonth, compareYear } = req.query;
    
    // Default base to current month if not provided
    const istNow = new Date(Date.now() + 5.5 * 3600000);
    const bMonth = parseInt(baseMonth || (istNow.getMonth() + 1));
    const bYear  = parseInt(baseYear || istNow.getFullYear());
    
    // Default compare to previous month if not provided
    let cMonth = parseInt(compareMonth);
    let cYear = parseInt(compareYear);
    if (!compareMonth || !compareYear) {
      cMonth = bMonth - 1;
      cYear = bYear;
      if (cMonth === 0) { cMonth = 12; cYear -= 1; }
    }

    const branchQuery = `
      SELECT 
        b.id as branch_id, b.name as branch_name,
        (SELECT COALESCE(SUM(t.amount), 0) FROM transactions t JOIN users u ON u.id = t.employee_id WHERE u.branch = b.name AND EXTRACT(MONTH FROM t.created_at) = $1 AND EXTRACT(YEAR FROM t.created_at) = $2) as base_vol,
        (SELECT COALESCE(SUM(t.amount), 0) FROM transactions t JOIN users u ON u.id = t.employee_id WHERE u.branch = b.name AND EXTRACT(MONTH FROM t.created_at) = $3 AND EXTRACT(YEAR FROM t.created_at) = $4) as compare_vol,
        (SELECT COUNT(id) FROM customers c WHERE c.branch = b.name AND EXTRACT(MONTH FROM created_at) = $1 AND EXTRACT(YEAR FROM created_at) = $2) as base_cust,
        (SELECT COUNT(id) FROM customers c WHERE c.branch = b.name AND EXTRACT(MONTH FROM created_at) = $3 AND EXTRACT(YEAR FROM created_at) = $4) as compare_cust
      FROM branches b
      ORDER BY b.name
    `;
    const empQuery = `
      SELECT 
        u.id as user_id, u.name as employee_name, u.branch,
        (SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE employee_id = u.id AND EXTRACT(MONTH FROM created_at) = $1 AND EXTRACT(YEAR FROM created_at) = $2) as base_vol,
        (SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE employee_id = u.id AND EXTRACT(MONTH FROM created_at) = $3 AND EXTRACT(YEAR FROM created_at) = $4) as compare_vol,
        (SELECT COUNT(id) FROM customers WHERE added_by = u.id AND EXTRACT(MONTH FROM created_at) = $1 AND EXTRACT(YEAR FROM created_at) = $2) as base_cust,
        (SELECT COUNT(id) FROM customers WHERE added_by = u.id AND EXTRACT(MONTH FROM created_at) = $3 AND EXTRACT(YEAR FROM created_at) = $4) as compare_cust
      FROM users u
      WHERE u.is_employee = true
      ORDER BY u.name
    `;
    const [branches, employees] = await Promise.all([
      pool.query(branchQuery, [bMonth, bYear, cMonth, cYear]),
      pool.query(empQuery, [bMonth, bYear, cMonth, cYear])
    ]);
    res.json({ branches: branches.rows, employees: employees.rows });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Growth / Degrowth (Admin) ─────────────────────────────────
router.get('/growth/admin', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const { baseMonth, baseYear, compareMonth, compareYear } = req.query;
    if (!req.user.branch) return res.status(400).json({ error: 'Admin has no branch assigned' });
    
    // Default base to current month if not provided
    const istNow = new Date(Date.now() + 5.5 * 3600000);
    const bMonth = parseInt(baseMonth || (istNow.getMonth() + 1));
    const bYear  = parseInt(baseYear || istNow.getFullYear());
    
    // Default compare to previous month if not provided
    let cMonth = parseInt(compareMonth);
    let cYear = parseInt(compareYear);
    if (!compareMonth || !compareYear) {
      cMonth = bMonth - 1;
      cYear = bYear;
      if (cMonth === 0) { cMonth = 12; cYear -= 1; }
    }

    const branchId = req.user.branch;

    const q = `
      SELECT 
        u.id as user_id, u.name as employee_name,
        (SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE employee_id = u.id AND EXTRACT(MONTH FROM created_at) = $1 AND EXTRACT(YEAR FROM created_at) = $2) as base_vol,
        (SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE employee_id = u.id AND EXTRACT(MONTH FROM created_at) = $3 AND EXTRACT(YEAR FROM created_at) = $4) as compare_vol,
        (SELECT COUNT(id) FROM customers WHERE added_by = u.id AND EXTRACT(MONTH FROM created_at) = $1 AND EXTRACT(YEAR FROM created_at) = $2) as base_cust,
        (SELECT COUNT(id) FROM customers WHERE added_by = u.id AND EXTRACT(MONTH FROM created_at) = $3 AND EXTRACT(YEAR FROM created_at) = $4) as compare_cust
      FROM users u
      WHERE u.branch = $5 AND u.is_employee = true
      ORDER BY u.name
    `;
    const r = await pool.query(q, [bMonth, bYear, cMonth, cYear, branchId]);
    res.json(r.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

"""

new_content = content[:start_idx] + new_routes + content[end_idx:]

with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'w') as f:
    f.write(new_content)

print("dashboard.js updated successfully")
