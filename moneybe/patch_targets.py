with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'r') as f:
    content = f.read()

target_str = """    if (!r.rows.length) {
      // Return 0s if no target is set
      const achievedR = await pool.query(`SELECT COALESCE(SUM(amount), 0) as achieved_amount FROM transactions WHERE employee_id = $1 AND EXTRACT(MONTH FROM created_at) = $2 AND EXTRACT(YEAR FROM created_at) = $3`, [userId, month, year]);
      return res.json({ target_amount: 0, achieved_amount: achievedR.rows[0].achieved_amount });
    }
    res.json(r.rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});"""

new_str = target_str + """

router.get('/employee/target-history', authMiddleware, requireRole('is_employee'), async (req, res) => {
  try {
    const userId = req.user.id;
    const q = `
      WITH months AS (
        SELECT DISTINCT EXTRACT(MONTH FROM created_at) as month, EXTRACT(YEAR FROM created_at) as year FROM transactions WHERE employee_id = $1
        UNION
        SELECT month, year FROM employee_targets WHERE user_id = $1
      )
      SELECT 
        m.month, m.year,
        COALESCE((SELECT target_amount FROM employee_targets WHERE user_id = $1 AND month = m.month AND year = m.year), 0) as target_amount,
        COALESCE((SELECT SUM(amount) FROM transactions WHERE employee_id = $1 AND EXTRACT(MONTH FROM created_at) = m.month AND EXTRACT(YEAR FROM created_at) = m.year), 0) as achieved_amount,
        COALESCE((SELECT COUNT(id) FROM customers WHERE added_by = $1 AND EXTRACT(MONTH FROM created_at) = m.month AND EXTRACT(YEAR FROM created_at) = m.year), 0) as customers_added
      FROM months m
      ORDER BY m.year DESC, m.month DESC
    `;
    const r = await pool.query(q, [userId]);
    res.json(r.rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});"""

if target_str in content:
    content = content.replace(target_str, new_str)
    with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'w') as f:
        f.write(content)
    print("Patched successfully")
else:
    print("Could not find target_str")
