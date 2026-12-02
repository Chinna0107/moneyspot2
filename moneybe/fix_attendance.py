import re

with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'r') as f:
    content = f.read()

start_marker = "// ── GET attendance with filters (day/month/year) ──────────────\nrouter.get('/attendance'"
start_idx = content.find(start_marker)

if start_idx == -1:
    print("Could not find start marker")
    exit(1)

# Find the end of this router block. It ends right before "// ── Mark attendance"
end_marker = "// ── Mark attendance"
end_idx = content.find(end_marker, start_idx)

if end_idx == -1:
    print("Could not find end marker")
    exit(1)

new_block = """// ── GET attendance with filters (day/month/year) ──────────────
router.get('/attendance', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const { date, month, year, view = 'day' } = req.query
    let cacheKey, query, params
    const branchFilter = (!req.user.is_superadmin && req.user.branch) ? req.user.branch : null;

    if (view === 'month' && month && year) {
      cacheKey = `attendance:month:${year}:${month}`
      query = `
        SELECT a.id, u.name AS employee_name, u.email, a.check_in, a.check_out,
               a.status, a.date, a.minutes, a.coins_earned
        FROM attendance a JOIN users u ON a.user_id = u.id
        WHERE EXTRACT(MONTH FROM a.date)=$1 AND EXTRACT(YEAR FROM a.date)=$2`
      params = [month, year]
    } else if (view === 'year' && year) {
      cacheKey = `attendance:year:${year}`
      query = `
        SELECT a.id, u.name AS employee_name, u.email, a.check_in, a.check_out,
               a.status, a.date, a.minutes, a.coins_earned
        FROM attendance a JOIN users u ON a.user_id = u.id
        WHERE EXTRACT(YEAR FROM a.date)=$1`
      params = [year]
    } else {
      const filterDate = date || new Date().toISOString().split('T')[0]
      cacheKey = `attendance:day:${filterDate}`
      query = `
        SELECT a.id, u.name AS employee_name, u.email, a.check_in, a.check_out,
               a.status, a.date, a.minutes, a.coins_earned
        FROM attendance a JOIN users u ON a.user_id = u.id
        WHERE a.date=$1`
      params = [filterDate]
    }

    if (branchFilter) {
      query += ` AND u.branch = $${params.length + 1}`;
      params.push(branchFilter);
      cacheKey += `:branch:${branchFilter}`;
    } else {
      cacheKey += `:all`;
    }
    
    if (view === 'month' || view === 'year') {
      query += ' ORDER BY a.date DESC, u.name ASC';
    } else {
      query += ' ORDER BY a.check_in ASC';
    }

    const data = await cached(cacheKey, CACHE_TTL, async () => {
      const r = await pool.query(query, params)
      return r.rows
    })
    res.json(data)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

"""

new_content = content[:start_idx] + new_block + content[end_idx:]

with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'w') as f:
    f.write(new_content)

print("dashboard.js updated successfully")
