const fs = require('fs');
const file = '/Users/hemanthkancharla/Documents/zewotech/money/moneybe/routes/dashboard.js';
let content = fs.readFileSync(file, 'utf8');

const performanceRoutes = `

// ── Admin & SuperAdmin Performance ──────────────────────────────────────
router.get('/admin/performance', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const { from, to } = req.query;
    let dateFilter = '';
    let params = [req.user.branch];
    if (from && to) {
      dateFilter = \` AND DATE(t.created_at) >= $2 AND DATE(t.created_at) <= $3\`;
      params.push(from, to);
    } else if (from === 'today') {
      dateFilter = \` AND DATE(t.created_at) = CURRENT_DATE\`;
    }

    // Platform-wise Performance
    const platformQuery = \`
      SELECT t.platform, COUNT(t.id) as txns, SUM(t.amount) as volume, u.branch
      FROM transactions t
      JOIN users u ON u.id = t.employee_id
      WHERE u.branch = $1 \${dateFilter} AND t.platform IS NOT NULL AND t.platform != ''
      GROUP BY t.platform, u.branch
      ORDER BY volume DESC
    \`;
    const platformRes = await pool.query(platformQuery, params);

    // Top Employee (for current month by default if no date passed, or using the filter)
    let topEmpFilter = dateFilter;
    if (!from || from === 'month') {
      topEmpFilter = \` AND date_trunc('month', t.created_at) = date_trunc('month', CURRENT_DATE)\`;
    }
    
    const topEmpQuery = \`
      SELECT u.id, u.name, COUNT(t.id) as txns, SUM(t.amount) as volume,
             (SELECT target_amount FROM employee_targets et WHERE et.user_id = u.id ORDER BY et.created_at DESC LIMIT 1) as target_amount
      FROM transactions t
      JOIN users u ON u.id = t.employee_id
      WHERE u.branch = $1 \${topEmpFilter}
      GROUP BY u.id, u.name
      ORDER BY volume DESC
      LIMIT 1
    \`;
    const topEmpRes = await pool.query(topEmpQuery, params);
    
    let topEmployee = topEmpRes.rows[0] || null;
    if (topEmployee) {
      topEmployee.target_achievement = topEmployee.target_amount ? (topEmployee.volume / topEmployee.target_amount) * 100 : 0;
    }

    res.json({ platforms: platformRes.rows, topEmployee });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/superadmin/performance', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const { from, to } = req.query;
    let dateFilter = '';
    let params = [];
    if (from && to) {
      dateFilter = \` WHERE DATE(t.created_at) >= $1 AND DATE(t.created_at) <= $2\`;
      params.push(from, to);
    } else if (from === 'today') {
      dateFilter = \` WHERE DATE(t.created_at) = CURRENT_DATE\`;
    }

    // Platform-wise Performance across all branches
    const platformQuery = \`
      SELECT t.platform, COUNT(t.id) as txns, SUM(t.amount) as volume, u.branch
      FROM transactions t
      JOIN users u ON u.id = t.employee_id
      \${dateFilter ? dateFilter + ' AND ' : 'WHERE '} t.platform IS NOT NULL AND t.platform != ''
      GROUP BY t.platform, u.branch
      ORDER BY volume DESC
    \`;
    const platformRes = await pool.query(platformQuery, params);

    // Top Employee across all branches
    let topEmpFilter = dateFilter;
    if (!from || from === 'month') {
      topEmpFilter = \` WHERE date_trunc('month', t.created_at) = date_trunc('month', CURRENT_DATE)\`;
    }
    
    const topEmpQuery = \`
      SELECT u.id, u.name, u.branch, COUNT(t.id) as txns, SUM(t.amount) as volume,
             (SELECT target_amount FROM employee_targets et WHERE et.user_id = u.id ORDER BY et.created_at DESC LIMIT 1) as target_amount
      FROM transactions t
      JOIN users u ON u.id = t.employee_id
      \${topEmpFilter}
      GROUP BY u.id, u.name, u.branch
      ORDER BY volume DESC
      LIMIT 1
    \`;
    const topEmpRes = await pool.query(topEmpQuery, params);
    
    let topEmployee = topEmpRes.rows[0] || null;
    if (topEmployee) {
      topEmployee.target_achievement = topEmployee.target_amount ? (topEmployee.volume / topEmployee.target_amount) * 100 : 0;
    }

    res.json({ platforms: platformRes.rows, topEmployee });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
`;

if(!content.includes('/admin/performance')) {
  content = content.replace('module.exports = router', performanceRoutes + '\\nmodule.exports = router');
  fs.writeFileSync(file, content);
  console.log("Added performance routes.");
} else {
  console.log("Already added");
}
