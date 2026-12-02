const fs = require('fs');
const file = '/Users/hemanthkancharla/Documents/zewotech/money/moneybe/routes/dashboard.js';
let content = fs.readFileSync(file, 'utf8');

const endpoints = `
// ── Employee Master Profile ─────────────────────────────────────────────
router.get('/employees/:id/master-profile', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const { id } = req.params;
    
    // Check if employee belongs to this branch if admin
    const empQ = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
    if (empQ.rows.length === 0) return res.status(404).json({ error: 'Employee not found' });
    const emp = empQ.rows[0];
    if (req.user.role === 'admin' && emp.branch !== req.user.branch) {
      return res.status(403).json({ error: 'Not authorized for this branch' });
    }
    
    // Fetch salary history
    const salaryQ = await pool.query(\`
      SELECT h.*, u.name as updated_by_name
      FROM employee_salary_history h
      LEFT JOIN users u ON u.id = h.updated_by
      WHERE h.user_id = $1
      ORDER BY h.created_at DESC
    \`, [id]);
    
    // Fetch role history
    const roleQ = await pool.query(\`
      SELECT h.*, u.name as updated_by_name
      FROM employee_role_history h
      LEFT JOIN users u ON u.id = h.updated_by
      WHERE h.user_id = $1
      ORDER BY h.created_at DESC
    \`, [id]);
    
    res.json({
      employee: {
        id: emp.id,
        name: emp.name,
        branch: emp.branch,
        role: emp.role,
        joining_date: emp.joining_date,
        salary: emp.salary,
        employment_status: emp.employment_status,
      },
      salary_history: salaryQ.rows,
      role_history: roleQ.rows
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/employees/:id/salary', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const { new_salary, effective_date } = req.body;
    
    // Verify admin branch match
    const empQ = await pool.query('SELECT salary, branch FROM users WHERE id = $1', [id]);
    if (empQ.rows.length === 0) return res.status(404).json({ error: 'Employee not found' });
    const emp = empQ.rows[0];
    if (req.user.role === 'admin' && emp.branch !== req.user.branch) {
      return res.status(403).json({ error: 'Not authorized for this branch' });
    }
    
    const old_salary = emp.salary || 0;
    
    await pool.query('BEGIN');
    await pool.query('UPDATE users SET salary = $1 WHERE id = $2', [new_salary, id]);
    await pool.query(\`
      INSERT INTO employee_salary_history (user_id, old_salary, new_salary, effective_date, updated_by)
      VALUES ($1, $2, $3, $4, $5)
    \`, [id, old_salary, new_salary, effective_date || new Date(), req.user.id]);
    await pool.query('COMMIT');
    
    res.json({ message: 'Salary updated successfully' });
  } catch (err) {
    await pool.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

router.put('/employees/:id/role', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const { new_role, effective_date } = req.body;
    
    // Verify admin branch match
    const empQ = await pool.query('SELECT role, branch FROM users WHERE id = $1', [id]);
    if (empQ.rows.length === 0) return res.status(404).json({ error: 'Employee not found' });
    const emp = empQ.rows[0];
    if (req.user.role === 'admin' && emp.branch !== req.user.branch) {
      return res.status(403).json({ error: 'Not authorized for this branch' });
    }
    
    const old_role = emp.role;
    
    await pool.query('BEGIN');
    await pool.query('UPDATE users SET role = $1 WHERE id = $2', [new_role, id]);
    await pool.query(\`
      INSERT INTO employee_role_history (user_id, old_role, new_role, effective_date, updated_by)
      VALUES ($1, $2, $3, $4, $5)
    \`, [id, old_role, new_role, effective_date || new Date(), req.user.id]);
    await pool.query('COMMIT');
    
    res.json({ message: 'Role updated successfully' });
  } catch (err) {
    await pool.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  }
});

`;

if (!content.includes('/employees/:id/master-profile')) {
  content = content.replace('module.exports = router', endpoints + '\nmodule.exports = router');
  fs.writeFileSync(file, content);
  console.log("Added Employee Master Profile routes.");
} else {
  console.log("Already added");
}
