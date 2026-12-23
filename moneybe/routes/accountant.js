const express = require('express')
const bcrypt = require('bcrypt')
const pool = require('../db')
const { authMiddleware, requireRole } = require('../middleware/auth')
const router = express.Router()

// Ensure schema columns/tables exist (idempotent safety net)
;(async () => {
  try {
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_accountant BOOLEAN DEFAULT FALSE`)
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_branches JSONB DEFAULT '[]'::jsonb`)
    await pool.query(`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS verification_status VARCHAR(20) DEFAULT 'pending'`)
    await pool.query(`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS verified_by INTEGER REFERENCES users(id)`)
    await pool.query(`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP`)
    await pool.query(`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS verification_notes TEXT`)
    await pool.query(`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS verification_details JSONB`)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS accountant_missed_entries (
        id SERIAL PRIMARY KEY,
        accountant_id INTEGER REFERENCES users(id) NOT NULL,
        branch VARCHAR(120) NOT NULL,
        wallet_platform VARCHAR(120) NOT NULL,
        discrepancy_type VARCHAR(40) NOT NULL DEFAULT 'unrecorded',
        moneyspot_txn_id INTEGER,
        recorded_amount NUMERIC(14,2) DEFAULT 0,
        actual_wallet_amount NUMERIC(14,2) NOT NULL,
        difference_amount NUMERIC(14,2) NOT NULL,
        wallet_txn_id VARCHAR(120),
        txn_date DATE DEFAULT CURRENT_DATE,
        notes TEXT,
        status VARCHAR(20) DEFAULT 'open',
        created_at TIMESTAMP DEFAULT NOW()
      )
    `)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS accountant_daily_reports (
        id SERIAL PRIMARY KEY,
        accountant_id INTEGER REFERENCES users(id) NOT NULL,
        branch VARCHAR(120) NOT NULL,
        report_date DATE NOT NULL DEFAULT CURRENT_DATE,
        total_transactions INTEGER DEFAULT 0,
        verified_count INTEGER DEFAULT 0,
        missed_count INTEGER DEFAULT 0,
        pending_count INTEGER DEFAULT 0,
        verified_amount NUMERIC(14,2) DEFAULT 0,
        missed_amount NUMERIC(14,2) DEFAULT 0,
        opening_balance NUMERIC(14,2) DEFAULT 0,
        closing_balance NUMERIC(14,2) DEFAULT 0,
        notes TEXT,
        submitted_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(accountant_id, branch, report_date)
      )
    `)
  } catch (err) {
    console.error('accountant schema init warning:', err.message)
  }
})()

async function getAccountantBranches(req) {
  if (req.user.is_superadmin) return null // null = all branches
  if (req.user.is_admin && !req.user.is_accountant) {
    const r = await pool.query('SELECT branch FROM users WHERE id=$1', [req.user.id])
    return r.rows[0]?.branch ? [r.rows[0].branch] : []
  }
  const r = await pool.query('SELECT assigned_branches, branch FROM users WHERE id=$1', [req.user.id])
  const row = r.rows[0]
  if (!row) return []
  if (Array.isArray(row.assigned_branches) && row.assigned_branches.length > 0) {
    return row.assigned_branches
  }
  if (row.branch) {
    return row.branch.split(',').map(b => b.trim()).filter(Boolean)
  }
  return []
}

// ═══════════════════════════════════════════════════════════════
// SUPERADMIN: Manage Accountants
// ═══════════════════════════════════════════════════════════════

router.get('/list', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT id, name, email, mobile, pan, aadhar, branch, assigned_branches, is_active,
              pan_img_url, aadhar_img_url, docx_url, resume_url, photo_url, coins, created_at
       FROM users
       WHERE is_accountant = TRUE
       ORDER BY created_at DESC`
    )
    res.json(r.rows)
  } catch (err) {
    console.error('accountant/verify error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

router.post('/create', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  const {
    name, email, mobile, pan, aadhar, branches, password, mpin,
    pan_img_url, aadhar_img_url, docx_url, resume_url, photo_url
  } = req.body

  if (!name?.trim() || !email?.trim() || !mobile?.trim() || !pan?.trim() || !aadhar?.trim() || !password || !mpin) {
    return res.status(400).json({ error: 'All fields including name, email, mobile, PAN, Aadhar, password, and MPIN are required' })
  }
  if (!Array.isArray(branches) || branches.length === 0) {
    return res.status(400).json({ error: 'At least one branch must be selected' })
  }
  if (!/^\d{4}$/.test(String(mpin))) {
    return res.status(400).json({ error: 'MPIN must be 4 digits' })
  }

  try {
    const cleanBranches = branches.map(b => String(b).trim()).filter(Boolean)
    const branchStr = cleanBranches.join(', ')
    const passwordHash = await bcrypt.hash(password, 12)
    const mpinHash = await bcrypt.hash(String(mpin), 12)

    const r = await pool.query(
      `INSERT INTO users (
        name, email, mobile, pan, aadhar, branch, assigned_branches,
        password_hash, mpin_hash, is_employee, is_accountant, is_admin, role,
        pan_img_url, aadhar_img_url, docx_url, resume_url, photo_url
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,FALSE,TRUE,FALSE,'accountant',$10,$11,$12,$13,$14)
      RETURNING id, name, email, mobile, pan, aadhar, branch, assigned_branches, is_accountant, is_active, created_at`,
      [
        name.trim(), email.trim(), mobile.trim(), pan.trim().toUpperCase(), aadhar.trim(),
        branchStr, JSON.stringify(cleanBranches),
        passwordHash, mpinHash,
        pan_img_url || null, aadhar_img_url || null, docx_url || null, resume_url || null, photo_url || null
      ]
    )
    res.status(201).json({ message: 'Accountant created successfully', user: r.rows[0] })
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Email already exists' })
    res.status(500).json({ error: err.message })
  }
})

router.put('/:id', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  const { id } = req.params
  const { name, email, mobile, pan, aadhar, branches, password, mpin } = req.body
  try {
    const cleanBranches = Array.isArray(branches) ? branches.map(b => String(b).trim()).filter(Boolean) : null
    const updates = []
    const vals = []
    let idx = 1

    if (name?.trim()) { updates.push(`name=$${idx++}`); vals.push(name.trim()) }
    if (email?.trim()) { updates.push(`email=$${idx++}`); vals.push(email.trim()) }
    if (mobile?.trim()) { updates.push(`mobile=$${idx++}`); vals.push(mobile.trim()) }
    if (pan?.trim()) { updates.push(`pan=$${idx++}`); vals.push(pan.trim().toUpperCase()) }
    if (aadhar?.trim()) { updates.push(`aadhar=$${idx++}`); vals.push(aadhar.trim()) }
    if (cleanBranches && cleanBranches.length > 0) {
      updates.push(`branch=$${idx++}`); vals.push(cleanBranches.join(', '))
      updates.push(`assigned_branches=$${idx++}`); vals.push(JSON.stringify(cleanBranches))
    }
    if (password) {
      updates.push(`password_hash=$${idx++}`); vals.push(await bcrypt.hash(password, 12))
    }
    if (mpin && /^\d{4}$/.test(String(mpin))) {
      updates.push(`mpin_hash=$${idx++}`); vals.push(await bcrypt.hash(String(mpin), 12))
    }

    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' })
    vals.push(id)

    const r = await pool.query(
      `UPDATE users SET ${updates.join(', ')} WHERE id=$${idx} AND is_accountant=TRUE
       RETURNING id, name, email, mobile, pan, aadhar, branch, assigned_branches, is_active`,
      vals
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Accountant not found' })
    res.json({ message: 'Accountant updated', user: r.rows[0] })
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Email already exists' })
    res.status(500).json({ error: err.message })
  }
})

router.patch('/:id/toggle', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const r = await pool.query(
      `UPDATE users SET is_active = NOT is_active WHERE id=$1 AND is_accountant=TRUE RETURNING id, is_active`,
      [req.params.id]
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Accountant not found' })
    res.json(r.rows[0])
  } catch (err) {
    console.error('accountant/verify error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ═══════════════════════════════════════════════════════════════
// ACCOUNTANT ATTENDANCE (check-in → lunch → resume → check-out)
// ═══════════════════════════════════════════════════════════════

// Add lunch columns idempotently
;(async () => {
  try {
    await pool.query(`ALTER TABLE attendance ADD COLUMN IF NOT EXISTS lunch_start VARCHAR(5)`)
    await pool.query(`ALTER TABLE attendance ADD COLUMN IF NOT EXISTS lunch_end   VARCHAR(5)`)
  } catch (err) {
    console.error('accountant attendance schema init warning:', err.message)
  }
})()

const calcMins = (a, b) => {
  if (!a || !b) return 0
  const [ah, am] = a.split(':').map(Number)
  const [bh, bm] = b.split(':').map(Number)
  return Math.max(0, (bh * 60 + bm) - (ah * 60 + am))
}

router.get('/attendance/today', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  try {
    const istNow = new Date(Date.now() + 5.5 * 3600000)
    const today  = istNow.toISOString().split('T')[0]
    const r = await pool.query(
      `SELECT check_in, check_out, lunch_start, lunch_end, minutes, coins_earned, status
       FROM attendance WHERE user_id=$1 AND date=$2`,
      [req.user.id, today]
    )
    res.json(r.rows[0] || null)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

router.post('/attendance/mark', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  const { type } = req.body  // 'check_in' | 'lunch_start' | 'lunch_end' | 'check_out'
  const istNow = new Date(Date.now() + 5.5 * 3600000)
  const today  = istNow.toISOString().split('T')[0]
  const now    = istNow.toISOString().slice(11, 16)  // HH:MM IST

  try {
    const rec = await pool.query(
      `SELECT check_in, check_out, lunch_start, lunch_end FROM attendance WHERE user_id=$1 AND date=$2`,
      [req.user.id, today]
    )
    const row = rec.rows[0] || null

    if (type === 'check_in') {
      if (row?.check_out) return res.status(409).json({ error: 'Attendance already completed for today.' })
      if (row?.check_in)  return res.status(409).json({ error: 'Already checked in today.' })
      await pool.query(
        `INSERT INTO attendance (user_id, date, check_in, status) VALUES ($1,$2,$3,'Present')`,
        [req.user.id, today, now]
      )
      return res.json({ message: `Checked in at ${now}` })
    }

    if (!row?.check_in) return res.status(400).json({ error: 'Please check in first.' })
    if (row?.check_out)  return res.status(409).json({ error: 'Attendance already completed for today.' })

    if (type === 'lunch_start') {
      if (row?.lunch_start) return res.status(409).json({ error: 'Lunch break already started.' })
      await pool.query(
        `UPDATE attendance SET lunch_start=$1 WHERE user_id=$2 AND date=$3`,
        [now, req.user.id, today]
      )
      return res.json({ message: `Lunch started at ${now}` })
    }

    if (type === 'lunch_end') {
      if (!row?.lunch_start) return res.status(400).json({ error: 'Lunch break not started yet.' })
      if (row?.lunch_end)    return res.status(409).json({ error: 'Lunch break already ended.' })
      await pool.query(
        `UPDATE attendance SET lunch_end=$1 WHERE user_id=$2 AND date=$3`,
        [now, req.user.id, today]
      )
      return res.json({ message: `Resumed work at ${now}` })
    }

    if (type === 'check_out') {
      // Must have resumed from lunch if lunch was started
      if (row?.lunch_start && !row?.lunch_end) {
        return res.status(400).json({ error: 'Please resume from lunch before checking out.' })
      }
      const totalMins  = calcMins(row.check_in, now)
      const lunchMins  = calcMins(row.lunch_start, row.lunch_end)
      const netMinutes = Math.max(0, totalMins - lunchMins)
      const coinsEarned = netMinutes > 500 ? (netMinutes - 500) * 5 : 0

      await pool.query(
        `UPDATE attendance SET check_out=$1, minutes=$2, coins_earned=$3 WHERE user_id=$4 AND date=$5`,
        [now, netMinutes, coinsEarned, req.user.id, today]
      )
      if (coinsEarned > 0) {
        await pool.query('UPDATE users SET coins = coins + $1 WHERE id=$2', [coinsEarned, req.user.id])
      }
      return res.json({
        message: `Checked out at ${now}. Net time: ${Math.floor(netMinutes / 60)}h ${netMinutes % 60}m.${coinsEarned > 0 ? ` 🪙 +${coinsEarned} coins!` : ''}`,
        minutes: netMinutes,
        coinsEarned
      })
    }

    res.status(400).json({ error: 'Invalid type. Use check_in, lunch_start, lunch_end, or check_out.' })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ═══════════════════════════════════════════════════════════════
// ACCOUNTANT PANEL: Dashboard, Verifications, Balances, Reports
// ═══════════════════════════════════════════════════════════════

router.get('/dashboard', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  try {
    const branches = await getAccountantBranches(req)
    const { branch, from, to } = req.query
    const conditions = ['1=1']
    const params = []
    let idx = 1

    if (branches !== null) {
      conditions.push(`u.branch = ANY($${idx++}::text[])`)
      params.push(branches)
    }
    if (branch && branch !== 'all') {
      conditions.push(`u.branch = $${idx++}`)
      params.push(branch)
    }
    if (from) {
      conditions.push(`DATE(t.created_at + INTERVAL '5 hours 30 minutes') >= $${idx++}`)
      params.push(from)
    }
    if (to) {
      conditions.push(`DATE(t.created_at + INTERVAL '5 hours 30 minutes') <= $${idx++}`)
      params.push(to)
    }

    const statsR = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE COALESCE(t.verification_status, 'pending') = 'pending') AS pending_count,
        COALESCE(SUM(t.amount) FILTER (WHERE COALESCE(t.verification_status, 'pending') = 'pending'), 0) AS pending_amount,
        COUNT(*) FILTER (WHERE t.verification_status = 'verified') AS verified_count,
        COALESCE(SUM(t.amount) FILTER (WHERE t.verification_status = 'verified'), 0) AS verified_amount,
        COUNT(*) FILTER (WHERE t.verification_status = 'missed') AS missed_count,
        COALESCE(SUM(t.amount) FILTER (WHERE t.verification_status = 'missed'), 0) AS missed_amount,
        COUNT(*) FILTER (WHERE DATE(t.created_at + INTERVAL '5 hours 30 minutes') = CURRENT_DATE) AS today_total,
        COUNT(*) FILTER (WHERE DATE(t.created_at + INTERVAL '5 hours 30 minutes') = CURRENT_DATE AND t.verification_status = 'verified') AS today_verified,
        COALESCE(SUM(t.amount) FILTER (WHERE DATE(t.created_at + INTERVAL '5 hours 30 minutes') = CURRENT_DATE AND t.verification_status = 'verified'), 0) AS today_verified_amount
      FROM transactions t
      LEFT JOIN users u ON t.employee_id = u.id
      WHERE ${conditions.join(' AND ')}
    `, params)

    const branchBreakdownR = await pool.query(`
      SELECT
        u.branch,
        COUNT(*) FILTER (WHERE COALESCE(t.verification_status, 'pending') = 'pending') AS pending_count,
        COUNT(*) FILTER (WHERE t.verification_status = 'verified') AS verified_count,
        COUNT(*) FILTER (WHERE t.verification_status = 'missed') AS missed_count,
        COALESCE(SUM(t.amount) FILTER (WHERE t.verification_status = 'verified'), 0) AS verified_amount
      FROM transactions t
      LEFT JOIN users u ON t.employee_id = u.id
      WHERE ${conditions.join(' AND ')}
      GROUP BY u.branch
      ORDER BY u.branch
    `, params)

    const platformBreakdownR = await pool.query(`
      SELECT
        COALESCE(NULLIF(t.platform, ''), NULLIF(t.payment_mode, ''), 'Other') AS platform,
        COUNT(*) FILTER (WHERE COALESCE(t.verification_status, 'pending') = 'pending') AS pending_count,
        COUNT(*) FILTER (WHERE t.verification_status = 'verified') AS verified_count,
        COUNT(*) FILTER (WHERE t.verification_status = 'missed') AS missed_count,
        COALESCE(SUM(t.amount) FILTER (WHERE t.verification_status = 'verified'), 0) AS verified_amount
      FROM transactions t
      LEFT JOIN users u ON t.employee_id = u.id
      WHERE ${conditions.join(' AND ')}
      GROUP BY 1
      ORDER BY verified_amount DESC
    `, params)

    const serviceBreakdownR = await pool.query(`
      SELECT
        COALESCE(NULLIF(t.service_type, ''), 'Other') AS service_type,
        COUNT(*) FILTER (WHERE COALESCE(t.verification_status, 'pending') = 'pending') AS pending_count,
        COUNT(*) FILTER (WHERE t.verification_status = 'verified') AS verified_count,
        COUNT(*) FILTER (WHERE t.verification_status = 'missed') AS missed_count,
        COALESCE(SUM(t.amount) FILTER (WHERE t.verification_status = 'verified'), 0) AS verified_amount
      FROM transactions t
      LEFT JOIN users u ON t.employee_id = u.id
      WHERE ${conditions.join(' AND ')}
      GROUP BY 1
      ORDER BY verified_amount DESC
    `, params)

    res.json({
      assigned_branches: branches || [],
      stats: statsR.rows[0],
      branch_breakdown: branchBreakdownR.rows,
      platform_breakdown: platformBreakdownR.rows,
      service_breakdown: serviceBreakdownR.rows
    })
  } catch (err) {
    console.error('accountant/verify error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

router.get('/transactions', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  try {
    const branches = await getAccountantBranches(req)
    const { status, branch, service, date, from, to, search } = req.query

    const conditions = []
    const params = []
    let idx = 1

    if (branches !== null) {
      if (branches.length === 0) return res.json([])
      conditions.push(`u.branch = ANY($${idx++}::text[])`)
      params.push(branches)
    }
    if (branch && branch !== 'all') {
      conditions.push(`u.branch = $${idx++}`)
      params.push(branch)
    }
    if (service && service !== 'all') {
      conditions.push(`t.service_type = $${idx++}`)
      params.push(service)
    }
    if (status && status !== 'all') {
      if (status === 'pending') {
        conditions.push(`COALESCE(t.verification_status, 'pending') = 'pending'`)
      } else {
        conditions.push(`t.verification_status = $${idx++}`)
        params.push(status)
      }
    }
    if (date) {
      conditions.push(`DATE(t.created_at + INTERVAL '5 hours 30 minutes') = $${idx++}`)
      params.push(date)
    }
    if (from) {
      conditions.push(`DATE(t.created_at + INTERVAL '5 hours 30 minutes') >= $${idx++}`)
      params.push(from)
    }
    if (to) {
      conditions.push(`DATE(t.created_at + INTERVAL '5 hours 30 minutes') <= $${idx++}`)
      params.push(to)
    }
    if (search?.trim()) {
      conditions.push(`(c.name ILIKE $${idx} OR t.service_type ILIKE $${idx} OR u.branch ILIKE $${idx} OR CAST(t.id AS TEXT) = $${idx + 1})`)
      params.push(`%${search.trim()}%`, search.trim())
      idx += 2
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const r = await pool.query(`
      SELECT t.*, c.name AS customer_name, u.name AS employee_name, u.branch, v.name AS verified_by_name
      FROM transactions t
      LEFT JOIN customers c ON t.customer_id = c.id
      LEFT JOIN users u ON t.employee_id = u.id
      LEFT JOIN users v ON t.verified_by = v.id
      ${where}
      ORDER BY t.created_at DESC
      LIMIT 300
    `, params)

    res.json(r.rows)
  } catch (err) {
    console.error('accountant/transactions error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

router.patch('/transactions/:id/verify', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  const { id } = req.params
  const { status, notes, verification_details } = req.body
  if (!['verified', 'missed', 'pending'].includes(status)) {
    return res.status(400).json({ error: 'Invalid verification status. Must be verified, missed, or pending' })
  }
  try {
    const branches = await getAccountantBranches(req)
    const txR = await pool.query('SELECT t.id, t.verification_status, u.branch FROM transactions t LEFT JOIN users u ON t.employee_id = u.id WHERE t.id=$1', [id])
    if (!txR.rows.length) return res.status(404).json({ error: 'Transaction not found' })

    if (branches !== null && !branches.includes(txR.rows[0].branch)) {
      return res.status(403).json({ error: 'You are not assigned to this branch' })
    }

    const verifiedBy = status === 'pending' ? null : req.user.id
    const verifiedAt = status === 'pending' ? null : new Date()
    const r = await pool.query(
      `UPDATE transactions
       SET verification_status = $1,
           verified_by = $2,
           verified_at = $3,
           verification_notes = $4,
           verification_details = $5
       WHERE id = $6
       RETURNING *`,
      [status, verifiedBy, verifiedAt, notes || null, verification_details ? JSON.stringify(verification_details) : null, Number(id)]
    )
    const wasPending = !txR.rows[0].verification_status || txR.rows[0].verification_status === 'pending'
    if (wasPending && status !== 'pending') {
      await pool.query('UPDATE users SET coins = COALESCE(coins, 0) + 10 WHERE id = $1', [req.user.id])
      try {
        await pool.query(
          `INSERT INTO coin_transactions (user_id, coins, type, remarks, ref_id) VALUES ($1, $2, 'earn', $3, $4)`,
          [req.user.id, 10, `Verified transaction #${id} (${status})`, Number(id)]
        )
      } catch (_) {}
    }

    res.json({ message: `Transaction marked as ${status}`, transaction: r.rows[0], coins_awarded: wasPending && status !== 'pending' ? 10 : 0 })
  } catch (err) {
    console.error('accountant/verify error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// Wallets for assigned branches
router.get('/wallets', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  try {
    const branches = await getAccountantBranches(req)
    if (branches !== null && branches.length === 0) return res.json([])

    const query = branches === null
      ? 'SELECT * FROM wallets ORDER BY branch, name'
      : 'SELECT * FROM wallets WHERE branch = ANY($1::text[]) ORDER BY branch, name'
    const params = branches === null ? [] : [branches]
    const r = await pool.query(query, params)
    res.json(r.rows)
  } catch (err) {
    console.error('accountant/wallets error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// Opening & Closing Balances
router.get('/balances', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  try {
    const branches = await getAccountantBranches(req)
    const { branch } = req.query

    if (branches !== null && branches.length === 0) return res.json([])

    let query = `
      SELECT dc.*, u.name AS closed_by_name
      FROM daily_closing dc
      LEFT JOIN users u ON dc.closed_by = u.id
      WHERE 1=1
    `
    const params = []
    let idx = 1

    if (branches !== null) {
      query += ` AND dc.branch = ANY($${idx++}::text[])`
      params.push(branches)
    }
    if (branch && branch !== 'all') {
      query += ` AND dc.branch = $${idx++}`
      params.push(branch)
    }
    query += ` ORDER BY dc.date DESC, dc.branch LIMIT 100`

    const r = await pool.query(query, params)
    res.json(r.rows)
  } catch (err) {
    console.error('accountant/verify error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

router.post('/balances', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  const { branch, date, opening_balance, total_inflow, total_outflow, closing_balance } = req.body
  if (!branch) return res.status(400).json({ error: 'Branch is required' })
  try {
    const branches = await getAccountantBranches(req)
    if (branches !== null && !branches.includes(branch)) {
      return res.status(403).json({ error: 'You are not assigned to this branch' })
    }
    const targetDate = date || new Date().toISOString().split('T')[0]
    const r = await pool.query(
      `INSERT INTO daily_closing (branch, date, opening_balance, total_inflow, total_outflow, closing_balance, closed_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (branch, date) DO UPDATE SET
         opening_balance = EXCLUDED.opening_balance,
         total_inflow = EXCLUDED.total_inflow,
         total_outflow = EXCLUDED.total_outflow,
         closing_balance = EXCLUDED.closing_balance,
         closed_by = EXCLUDED.closed_by
       RETURNING *`,
      [branch, targetDate, Number(opening_balance || 0), Number(total_inflow || 0), Number(total_outflow || 0), Number(closing_balance || 0), req.user.id]
    )
    res.status(201).json({ message: 'Balance saved', balance: r.rows[0] })
  } catch (err) {
    console.error('accountant/verify error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// Employee-wise Verification Report
router.get('/employee-reports', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  try {
    const branches = await getAccountantBranches(req)
    if (branches !== null && branches.length === 0) return res.json([])

    const { branch, from, to } = req.query
    const conditions = ['1=1']
    const params = []
    let idx = 1

    if (branches !== null) {
      conditions.push(`u.branch = ANY($${idx++}::text[])`)
      params.push(branches)
    }
    if (branch && branch !== 'all') {
      conditions.push(`u.branch = $${idx++}`)
      params.push(branch)
    }
    if (from) {
      conditions.push(`DATE(t.created_at + INTERVAL '5 hours 30 minutes') >= $${idx++}`)
      params.push(from)
    }
    if (to) {
      conditions.push(`DATE(t.created_at + INTERVAL '5 hours 30 minutes') <= $${idx++}`)
      params.push(to)
    }

    const r = await pool.query(`
      SELECT
        u.id AS employee_id,
        u.name AS employee_name,
        u.branch,
        COUNT(t.id) AS total_txns,
        COUNT(t.id) FILTER (WHERE t.verification_status = 'verified') AS verified_count,
        COALESCE(SUM(t.amount) FILTER (WHERE t.verification_status = 'verified'), 0) AS verified_amount,
        COUNT(t.id) FILTER (WHERE COALESCE(t.verification_status, 'pending') = 'pending') AS pending_count,
        COALESCE(SUM(t.amount) FILTER (WHERE COALESCE(t.verification_status, 'pending') = 'pending'), 0) AS pending_amount,
        COUNT(t.id) FILTER (WHERE t.verification_status = 'missed') AS missed_count,
        COALESCE(SUM(t.amount) FILTER (WHERE t.verification_status = 'missed'), 0) AS missed_amount
      FROM users u
      INNER JOIN transactions t ON t.employee_id = u.id
      WHERE ${conditions.join(' AND ')}
      GROUP BY u.id, u.name, u.branch
      ORDER BY total_txns DESC, u.name ASC
    `, params)

    res.json(r.rows)
  } catch (err) {
    console.error('accountant/employee-reports error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// Platform / Wallet-wise Verification Report
router.get('/platform-reports', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  try {
    const branches = await getAccountantBranches(req)
    if (branches !== null && branches.length === 0) return res.json([])

    const { branch, from, to } = req.query
    const conditions = ['1=1']
    const params = []
    let idx = 1

    if (branches !== null) {
      conditions.push(`u.branch = ANY($${idx++}::text[])`)
      params.push(branches)
    }
    if (branch && branch !== 'all') {
      conditions.push(`u.branch = $${idx++}`)
      params.push(branch)
    }
    if (from) {
      conditions.push(`DATE(t.created_at + INTERVAL '5 hours 30 minutes') >= $${idx++}`)
      params.push(from)
    }
    if (to) {
      conditions.push(`DATE(t.created_at + INTERVAL '5 hours 30 minutes') <= $${idx++}`)
      params.push(to)
    }

    const r = await pool.query(`
      SELECT
        COALESCE(NULLIF(t.platform, ''), NULLIF(t.payment_mode, ''), 'Other') AS platform,
        u.branch,
        COUNT(t.id) AS total_txns,
        COALESCE(SUM(t.amount), 0) AS total_amount,
        COUNT(t.id) FILTER (WHERE t.verification_status = 'verified') AS verified_count,
        COALESCE(SUM(t.amount) FILTER (WHERE t.verification_status = 'verified'), 0) AS verified_amount,
        COUNT(t.id) FILTER (WHERE COALESCE(t.verification_status, 'pending') = 'pending') AS pending_count,
        COUNT(t.id) FILTER (WHERE t.verification_status = 'missed') AS missed_count
      FROM transactions t
      LEFT JOIN users u ON t.employee_id = u.id
      WHERE ${conditions.join(' AND ')}
      GROUP BY COALESCE(NULLIF(t.platform, ''), NULLIF(t.payment_mode, ''), 'Other'), u.branch
      ORDER BY total_amount DESC
    `, params)

    res.json(r.rows)
  } catch (err) {
    console.error('accountant/platform-reports error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// Missed / Unrecorded Wallet Discrepancies
router.get('/missed-entries', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  try {
    const branches = await getAccountantBranches(req)
    if (branches !== null && branches.length === 0) return res.json([])

    const branchFilter = branches === null ? '' : 'AND m.branch = ANY($1::text[])'
    const params = branches === null ? [] : [branches]

    const r = await pool.query(`
      SELECT m.*, u.name AS accountant_name
      FROM accountant_missed_entries m
      LEFT JOIN users u ON m.accountant_id = u.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY m.created_at DESC
      LIMIT 200
    `, params)
    res.json(r.rows)
  } catch (err) {
    console.error('accountant/missed-entries error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

router.post('/missed-entries', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  const {
    branch, wallet_platform, discrepancy_type, moneyspot_txn_id,
    recorded_amount, actual_wallet_amount, wallet_txn_id, txn_date, notes
  } = req.body

  if (!branch || !wallet_platform || actual_wallet_amount === undefined || actual_wallet_amount === '') {
    return res.status(400).json({ error: 'Branch, wallet/platform, and actual wallet amount are required' })
  }

  try {
    const branches = await getAccountantBranches(req)
    if (branches !== null && !branches.includes(branch)) {
      return res.status(403).json({ error: 'You are not assigned to this branch' })
    }

    const recAmt = Number(recorded_amount || 0)
    const actAmt = Number(actual_wallet_amount || 0)
    const diffAmt = actAmt - recAmt

    const r = await pool.query(
      `INSERT INTO accountant_missed_entries (
        accountant_id, branch, wallet_platform, discrepancy_type, moneyspot_txn_id,
        recorded_amount, actual_wallet_amount, difference_amount, wallet_txn_id, txn_date, notes
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      RETURNING *`,
      [
        req.user.id, branch, wallet_platform.trim(),
        discrepancy_type || 'unrecorded',
        moneyspot_txn_id ? Number(moneyspot_txn_id) : null,
        recAmt, actAmt, diffAmt,
        wallet_txn_id?.trim() || null,
        txn_date || new Date().toISOString().split('T')[0],
        notes?.trim() || null
      ]
    )
    res.status(201).json({ message: 'Missed wallet entry recorded', entry: r.rows[0] })
  } catch (err) {
    console.error('accountant/missed-entries POST error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

router.patch('/missed-entries/:id/resolve', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const r = await pool.query(
      `UPDATE accountant_missed_entries SET status = 'resolved' WHERE id = $1 RETURNING *`,
      [Number(req.params.id)]
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Entry not found' })
    res.json({ message: 'Discrepancy marked as resolved', entry: r.rows[0] })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Daily Reports
router.get('/daily-reports', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  try {
    const branches = await getAccountantBranches(req)
    if (branches !== null && branches.length === 0) return res.json([])

    const branchFilter = branches === null ? '' : 'AND r.branch = ANY($1::text[])'
    const params = branches === null ? [] : [branches]

    const r = await pool.query(`
      SELECT r.*, u.name AS accountant_name
      FROM accountant_daily_reports r
      LEFT JOIN users u ON r.accountant_id = u.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY r.report_date DESC, r.submitted_at DESC
      LIMIT 100
    `, params)

    res.json(r.rows)
  } catch (err) {
    console.error('accountant/verify error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

router.post('/daily-reports', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  const { branch, report_date, notes, opening_balance, closing_balance } = req.body
  if (!branch) return res.status(400).json({ error: 'Branch is required' })
  try {
    const branches = await getAccountantBranches(req)
    if (branches !== null && !branches.includes(branch)) {
      return res.status(403).json({ error: 'You are not assigned to this branch' })
    }
    const targetDate = report_date || new Date().toISOString().split('T')[0]

    const aggR = await pool.query(`
      SELECT
        COUNT(*) AS total_transactions,
        COUNT(*) FILTER (WHERE t.verification_status = 'verified') AS verified_count,
        COUNT(*) FILTER (WHERE t.verification_status = 'missed') AS missed_count,
        COUNT(*) FILTER (WHERE COALESCE(t.verification_status, 'pending') = 'pending') AS pending_count,
        COALESCE(SUM(t.amount) FILTER (WHERE t.verification_status = 'verified'), 0) AS verified_amount,
        COALESCE(SUM(t.amount) FILTER (WHERE t.verification_status = 'missed'), 0) AS missed_amount
      FROM transactions t
      LEFT JOIN users u ON t.employee_id = u.id
      WHERE u.branch = $1
        AND (
          DATE(t.created_at + INTERVAL '5 hours 30 minutes') = $2
          OR DATE(t.verified_at + INTERVAL '5 hours 30 minutes') = $2
        )
    `, [branch, targetDate])

    const agg = aggR.rows[0]
    const r = await pool.query(`
      INSERT INTO accountant_daily_reports (
        accountant_id, branch, report_date, total_transactions,
        verified_count, missed_count, pending_count,
        verified_amount, missed_amount, opening_balance, closing_balance, notes
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      ON CONFLICT (accountant_id, branch, report_date) DO UPDATE SET
        total_transactions = EXCLUDED.total_transactions,
        verified_count = EXCLUDED.verified_count,
        missed_count = EXCLUDED.missed_count,
        pending_count = EXCLUDED.pending_count,
        verified_amount = EXCLUDED.verified_amount,
        missed_amount = EXCLUDED.missed_amount,
        opening_balance = EXCLUDED.opening_balance,
        closing_balance = EXCLUDED.closing_balance,
        notes = EXCLUDED.notes,
        submitted_at = NOW()
      RETURNING *
    `, [
      req.user.id, branch, targetDate,
      Number(agg.total_transactions), Number(agg.verified_count), Number(agg.missed_count), Number(agg.pending_count),
      Number(agg.verified_amount), Number(agg.missed_amount),
      Number(opening_balance || 0), Number(closing_balance || 0), notes || null
    ])

    res.status(201).json({ message: 'Daily report submitted', report: r.rows[0] })
  } catch (err) {
    console.error('accountant/verify error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ═══════════════════════════════════════════════════════════════
// ACCOUNTANT ATTENDANCE: Today & Mark
// ═══════════════════════════════════════════════════════════════

router.get('/attendance/today', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0]
    const r = await pool.query(
      'SELECT check_in, lunch_start, lunch_end, check_out FROM attendance WHERE user_id=$1 AND date=$2',
      [req.user.id, today]
    )
    res.json(r.rows[0] || {})
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.post('/attendance/mark', authMiddleware, requireRole('is_accountant', 'is_admin'), async (req, res) => {
  const { type } = req.body
  const allowed = ['check_in', 'lunch_start', 'lunch_end', 'check_out']
  if (!allowed.includes(type)) {
    return res.status(400).json({ error: 'Invalid attendance type' })
  }
  try {
    const today = new Date().toISOString().split('T')[0]
    const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
    await pool.query(
      `INSERT INTO attendance (user_id, date, ${type})
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, date) DO UPDATE SET ${type} = EXCLUDED.${type}`,
      [req.user.id, today, nowTime]
    )
    res.json({ message: `Marked ${type.replace('_', ' ')} at ${nowTime}` })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ═══════════════════════════════════════════════════════════════
// ADMIN & SUPERADMIN: View Verified Transactions & Daily Reports
// ═══════════════════════════════════════════════════════════════

router.get('/admin/verified-transactions', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const branches = await getAccountantBranches(req)
    const { status, branch, service, date } = req.query
    const conditions = ['1=1']
    const params = []
    let idx = 1

    if (branches !== null) {
      if (branches.length === 0) return res.json([])
      conditions.push(`u.branch = ANY($${idx++}::text[])`)
      params.push(branches)
    }
    if (branch && branch !== 'all') {
      conditions.push(`u.branch = $${idx++}`)
      params.push(branch)
    }
    if (service && service !== 'all') {
      conditions.push(`t.service_type = $${idx++}`)
      params.push(service)
    }
    if (status && status !== 'all') {
      conditions.push(`t.verification_status = $${idx++}`)
      params.push(status)
    }
    if (date) {
      conditions.push(`DATE(t.verified_at + INTERVAL '5 hours 30 minutes') = $${idx++}`)
      params.push(date)
    }

    const r = await pool.query(`
      SELECT t.*, c.name AS customer_name, u.name AS employee_name, u.branch, v.name AS verified_by_name
      FROM transactions t
      LEFT JOIN customers c ON t.customer_id = c.id
      LEFT JOIN users u ON t.employee_id = u.id
      LEFT JOIN users v ON t.verified_by = v.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY t.verified_at DESC NULLS LAST, t.created_at DESC
      LIMIT 300
    `, params)
    res.json(r.rows)
  } catch (err) {
    console.error('accountant/verify error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

router.get('/admin/daily-reports', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const branches = await getAccountantBranches(req)
    const { branch, date } = req.query
    const conditions = ['1=1']
    const params = []
    let idx = 1

    if (branches !== null) {
      if (branches.length === 0) return res.json([])
      conditions.push(`r.branch = ANY($${idx++}::text[])`)
      params.push(branches)
    }
    if (branch && branch !== 'all') {
      conditions.push(`r.branch = $${idx++}`)
      params.push(branch)
    }
    if (date) {
      conditions.push(`r.report_date = $${idx++}`)
      params.push(date)
    }

    const r = await pool.query(`
      SELECT r.*, u.name AS accountant_name, u.email AS accountant_email
      FROM accountant_daily_reports r
      LEFT JOIN users u ON r.accountant_id = u.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY r.report_date DESC, r.submitted_at DESC
      LIMIT 200
    `, params)
    res.json(r.rows)
  } catch (err) {
    console.error('accountant/verify error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
