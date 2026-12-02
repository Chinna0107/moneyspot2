import re

with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'r') as f:
    content = f.read()

# Replace the superadmin growth logic
old_block = """    const q = `
      SELECT 
        b.id as branch_id, b.name as branch_name,
        COALESCE(SUM(t.amount) FILTER (WHERE EXTRACT(MONTH FROM t.created_at) = $1 AND EXTRACT(YEAR FROM t.created_at) = $2), 0) as current_month_vol,
        COALESCE(SUM(t.amount) FILTER (WHERE EXTRACT(MONTH FROM t.created_at) = $3 AND EXTRACT(YEAR FROM t.created_at) = $4), 0) as prev_month_vol
      FROM branches b
      LEFT JOIN users u ON u.branch = b.name
      LEFT JOIN transactions t ON t.employee_id = u.id
      GROUP BY b.id, b.name
    `;
    const r = await pool.query(q, [currentMonth, currentYear, prevMonth, prevYear]);
    res.json(r.rows);"""

new_block = """    const branchQuery = `
      SELECT 
        b.id as branch_id, b.name as branch_name,
        COALESCE(SUM(t.amount) FILTER (WHERE EXTRACT(MONTH FROM t.created_at) = $1 AND EXTRACT(YEAR FROM t.created_at) = $2), 0) as current_month_vol,
        COALESCE(SUM(t.amount) FILTER (WHERE EXTRACT(MONTH FROM t.created_at) = $3 AND EXTRACT(YEAR FROM t.created_at) = $4), 0) as prev_month_vol
      FROM branches b
      LEFT JOIN users u ON u.branch = b.name
      LEFT JOIN transactions t ON t.employee_id = u.id
      GROUP BY b.id, b.name
    `;
    const empQuery = `
      SELECT 
        u.id as user_id, u.name as employee_name, u.branch,
        COALESCE(SUM(t.amount) FILTER (WHERE EXTRACT(MONTH FROM t.created_at) = $1 AND EXTRACT(YEAR FROM t.created_at) = $2), 0) as current_month_vol,
        COALESCE(SUM(t.amount) FILTER (WHERE EXTRACT(MONTH FROM t.created_at) = $3 AND EXTRACT(YEAR FROM t.created_at) = $4), 0) as prev_month_vol
      FROM users u
      LEFT JOIN transactions t ON t.employee_id = u.id
      WHERE u.is_employee = true
      GROUP BY u.id, u.name, u.branch
    `;
    const [branches, employees] = await Promise.all([
      pool.query(branchQuery, [currentMonth, currentYear, prevMonth, prevYear]),
      pool.query(empQuery, [currentMonth, currentYear, prevMonth, prevYear])
    ]);
    res.json({ branches: branches.rows, employees: employees.rows });"""

content = content.replace(old_block, new_block)

with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'w') as f:
    f.write(content)

print("dashboard.js updated successfully")
