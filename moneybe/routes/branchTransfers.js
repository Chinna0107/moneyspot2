const express = require('express')
const router  = express.Router()
const pool    = require('../db')
const { authMiddleware, requireRole } = require('../middleware/auth')

// Helper: get branch scope for caller
const getBranch = async (req) => {
  if (req.user.is_superadmin) return req.query.branch || null
  const r = await pool.query('SELECT branch FROM users WHERE id=$1', [req.user.id])
  return r.rows[0]?.branch || null
}

// Helper: record a ledger entry inside a transaction
const addLedgerEntry = async (client, { branch, wallet_id, wallet_name, type, amount, remarks, ref_type, ref_id }) => {
  const wR = await client.query('SELECT balance FROM wallets WHERE id=$1 FOR UPDATE', [wallet_id])
  if (!wR.rows.length) throw new Error(`Wallet ${wallet_id} not found`)
  const curBal = parseFloat(wR.rows[0].balance)
  const newBal = type === 'credit' ? curBal + parseFloat(amount) : curBal - parseFloat(amount)
  await client.query('UPDATE wallets SET balance=$1 WHERE id=$2', [newBal, wallet_id])
  await client.query(
    `INSERT INTO ledger (branch, wallet_id, wallet_name, type, amount, balance, remarks, ref_type, ref_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [branch, wallet_id, wallet_name, type, amount, newBal, remarks || null, ref_type || null, ref_id || null]
  )
  return newBal
}

// ── GET /finance/branch-transfers ─────────────────────────────
// Returns transfers list scoped to role/branch + summary counts
router.get('/', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  try {
    const isSuper = !!req.user.is_superadmin
    const userBranch = await getBranch(req)
    const { status, view, search, from_date, to_date, branch } = req.query

    // Target branch filter
    const activeBranch = isSuper ? (branch || null) : userBranch

    let conditions = []
    let params = []

    if (activeBranch) {
      if (view === 'incoming') {
        params.push(activeBranch)
        conditions.push(`b.target_branch = $${params.length}`)
      } else if (view === 'outgoing') {
        params.push(activeBranch)
        conditions.push(`b.requesting_branch = $${params.length}`)
      } else {
        params.push(activeBranch)
        conditions.push(`(b.requesting_branch = $${params.length} OR b.target_branch = $${params.length})`)
      }
    }

    if (status && status !== 'all') {
      params.push(status)
      conditions.push(`b.status = $${params.length}`)
    }

    if (search && search.trim()) {
      params.push(`%${search.trim()}%`)
      const idx = params.length
      conditions.push(`(
        b.request_no ILIKE $${idx} OR 
        b.customer_name ILIKE $${idx} OR 
        b.customer_phone ILIKE $${idx} OR 
        b.purpose ILIKE $${idx} OR
        b.requesting_branch ILIKE $${idx} OR
        b.target_branch ILIKE $${idx}
      )`)
    }

    if (from_date) {
      params.push(from_date)
      conditions.push(`DATE(b.created_at + INTERVAL '5 hours 30 minutes') >= $${params.length}`)
    }
    if (to_date) {
      params.push(to_date)
      conditions.push(`DATE(b.created_at + INTERVAL '5 hours 30 minutes') <= $${params.length}`)
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    const query = `
      SELECT b.*,
             u1.name as requester_user_name,
             u2.name as dispatcher_user_name,
             u3.name as receiver_user_name
      FROM branch_fund_transfers b
      LEFT JOIN users u1 ON b.requested_by = u1.id
      LEFT JOIN users u2 ON b.dispatched_by = u2.id
      LEFT JOIN users u3 ON b.received_by = u3.id
      ${whereClause}
      ORDER BY b.created_at DESC
      LIMIT 200
    `

    const result = await pool.query(query, params)

    // Summary calculations (scoped)
    let summaryWhere = []
    let summaryParams = []
    if (activeBranch) {
      summaryParams.push(activeBranch)
      summaryWhere.push(`(b.requesting_branch = $1 OR b.target_branch = $1)`)
    }
    const summaryWhereClause = summaryWhere.length ? `WHERE ${summaryWhere.join(' AND ')}` : ''

    const statsQuery = `
      SELECT 
        COUNT(*) as total_count,
        COUNT(CASE WHEN b.status = 'pending' THEN 1 END) as pending_count,
        COUNT(CASE WHEN b.status = 'approved' THEN 1 END) as in_transit_count,
        COUNT(CASE WHEN b.status = 'completed' THEN 1 END) as completed_count,
        COUNT(CASE WHEN b.status = 'rejected' THEN 1 END) as rejected_count,
        COALESCE(SUM(CASE WHEN b.status = 'completed' THEN b.amount ELSE 0 END), 0) as completed_volume,
        ${activeBranch ? `
          COALESCE(SUM(CASE WHEN b.requesting_branch = '${activeBranch}' AND b.status = 'completed' THEN b.amount ELSE 0 END), 0) as total_received_in,
          COALESCE(SUM(CASE WHEN b.target_branch = '${activeBranch}' AND b.status = 'completed' THEN b.amount ELSE 0 END), 0) as total_sent_out
        ` : `
          0 as total_received_in,
          0 as total_sent_out
        `}
      FROM branch_fund_transfers b
      ${summaryWhereClause}
    `
    const statsResult = await pool.query(statsQuery, summaryParams)

    res.json({
      transfers: result.rows,
      stats: statsResult.rows[0] || {},
      activeBranch
    })
  } catch (err) {
    console.error('Error fetching branch transfers:', err)
    res.status(500).json({ error: err.message })
  }
})

// ── GET /finance/branch-transfers/summary-matrix (Super Admin) ─
router.get('/summary-matrix', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const q = `
      SELECT 
        b.requesting_branch,
        b.target_branch,
        COUNT(*) as transfer_count,
        COALESCE(SUM(CASE WHEN b.status = 'completed' THEN b.amount ELSE 0 END), 0) as settled_amount,
        COALESCE(SUM(CASE WHEN b.status = 'pending' THEN b.amount ELSE 0 END), 0) as pending_amount,
        COALESCE(SUM(CASE WHEN b.status = 'approved' THEN b.amount ELSE 0 END), 0) as in_transit_amount
      FROM branch_fund_transfers b
      GROUP BY b.requesting_branch, b.target_branch
      ORDER BY settled_amount DESC
    `
    const result = await pool.query(q)
    res.json({ matrix: result.rows })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /finance/branch-transfers/wallets ─────────────────────
// List wallets for transfer actions (scoped to role/branch)
router.get('/wallets', authMiddleware, async (req, res) => {
  try {
    const isSuper = !!req.user.is_superadmin
    const userBranch = await getBranch(req)
    const { branch } = req.query
    const filterBranch = isSuper ? (branch || null) : userBranch

    let q = 'SELECT id, name, branch, balance, wallet_type FROM wallets WHERE is_active=TRUE'
    const params = []
    if (filterBranch) {
      params.push(filterBranch)
      q += ' AND branch=$1'
    }
    q += ' ORDER BY branch ASC, name ASC'

    const r = await pool.query(q, params)
    res.json({ wallets: r.rows })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /finance/branch-transfers/branches ─────────────────────
// List active branches for dropdowns
router.get('/branches', authMiddleware, async (req, res) => {
  try {
    const r = await pool.query('SELECT id, name FROM branches WHERE is_active=TRUE ORDER BY name ASC')
    res.json({ branches: r.rows })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── GET /finance/branch-transfers/customers/search ─────────────
// Fast search customers by phone or name to link with request
router.get('/customers/search', authMiddleware, async (req, res) => {
  try {
    const { q } = req.query
    if (!q || q.trim().length < 2) return res.json({ customers: [] })
    const term = `%${q.trim()}%`
    const r = await pool.query(
      `SELECT id, name, phone, branch, cibil_score, status 
       FROM customers 
       WHERE name ILIKE $1 OR phone ILIKE $1 
       LIMIT 10`,
      [term]
    )
    res.json({ customers: r.rows })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── POST /finance/branch-transfers/request ─────────────────────
// Raise a fund request (by Branch Admin, Employee, or Super Admin)
router.post('/request', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  try {
    const isSuper = !!req.user.is_superadmin
    let userBranch = await getBranch(req)
    const { target_branch, amount, customer_id, customer_name, customer_phone, purpose, urgency, requesting_branch } = req.body

    const reqBranch = isSuper && requesting_branch ? requesting_branch : userBranch
    if (!reqBranch) return res.status(400).json({ error: 'Requesting branch cannot be determined.' })
    if (!target_branch) return res.status(400).json({ error: 'Target branch is required.' })
    if (reqBranch.trim().toLowerCase() === target_branch.trim().toLowerCase()) {
      return res.status(400).json({ error: 'Cannot request funds from the same branch.' })
    }

    const numAmount = parseFloat(amount)
    if (!numAmount || numAmount <= 0) {
      return res.status(400).json({ error: 'Please enter a valid amount greater than 0.' })
    }

    // Generate unique Request Number: BFT-YYMMDD-XXXX
    const dateStr = new Date().toISOString().slice(2, 10).replace(/-/g, '')
    const randSuffix = Math.floor(1000 + Math.random() * 9000)
    const request_no = `BFT-${dateStr}-${randSuffix}`

    const insertQ = `
      INSERT INTO branch_fund_transfers (
        request_no,
        requesting_branch,
        target_branch,
        customer_id,
        customer_name,
        customer_phone,
        amount,
        purpose,
        urgency,
        status,
        requested_by,
        requested_by_name
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending', $10, $11)
      RETURNING *
    `
    const insertRes = await pool.query(insertQ, [
      request_no,
      reqBranch,
      target_branch,
      customer_id || null,
      customer_name || null,
      customer_phone || null,
      numAmount,
      purpose || null,
      urgency || 'Normal',
      req.user.id,
      req.user.name || req.user.email || 'Staff'
    ])

    res.json({
      success: true,
      message: `Fund request ${request_no} created successfully.`,
      transfer: insertRes.rows[0]
    })
  } catch (err) {
    console.error('Error creating fund request:', err)
    res.status(500).json({ error: err.message })
  }
})

// ── POST /finance/branch-transfers/:id/dispatch ────────────────
// Target branch (or Super Admin) approves and dispatches the funds
router.post('/:id/dispatch', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  const client = await pool.connect()
  try {
    const { id } = req.params
    const { from_wallet_id, transfer_mode, transaction_ref, remarks } = req.body
    const isSuper = !!req.user.is_superadmin
    const userBranch = await getBranch(req)

    await client.query('BEGIN')

    const sel = await client.query('SELECT * FROM branch_fund_transfers WHERE id=$1 FOR UPDATE', [id])
    if (!sel.rows.length) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'Fund request not found.' })
    }
    const transfer = sel.rows[0]

    if (transfer.status !== 'pending') {
      await client.query('ROLLBACK')
      return res.status(400).json({ error: `Request cannot be dispatched. Current status: ${transfer.status}` })
    }

    // Role check: Only target branch staff or super admin can dispatch
    if (!isSuper && transfer.target_branch.toLowerCase() !== (userBranch || '').toLowerCase()) {
      await client.query('ROLLBACK')
      return res.status(403).json({ error: `Only ${transfer.target_branch} branch can approve/dispatch this request.` })
    }

    if (!from_wallet_id) {
      await client.query('ROLLBACK')
      return res.status(400).json({ error: 'Please select a source wallet to debit funds from.' })
    }

    // Check wallet belongs to target branch
    const wR = await client.query('SELECT * FROM wallets WHERE id=$1', [from_wallet_id])
    if (!wR.rows.length) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'Selected wallet not found.' })
    }
    const wallet = wR.rows[0]
    if (!isSuper && wallet.branch.toLowerCase() !== transfer.target_branch.toLowerCase()) {
      await client.query('ROLLBACK')
      return res.status(400).json({ error: 'Wallet does not belong to the sending branch.' })
    }

    if (parseFloat(wallet.balance) < parseFloat(transfer.amount)) {
      await client.query('ROLLBACK')
      return res.status(400).json({ error: `Insufficient wallet balance in ${wallet.name}. Available: ₹${wallet.balance}, Required: ₹${transfer.amount}` })
    }

    // Debit source wallet and write ledger entry
    const ledgerRemarks = `Inter-Branch Fund Out to ${transfer.requesting_branch} (Req #${transfer.request_no})${transfer.customer_name ? ` for Cust: ${transfer.customer_name}` : ''}`
    await addLedgerEntry(client, {
      branch: wallet.branch,
      wallet_id: wallet.id,
      wallet_name: wallet.name,
      type: 'debit',
      amount: transfer.amount,
      remarks: remarks ? `${ledgerRemarks} | ${remarks}` : ledgerRemarks,
      ref_type: 'inter_branch_out',
      ref_id: transfer.id
    })

    // Update status to approved (In-transit awaiting receipt)
    const updQ = `
      UPDATE branch_fund_transfers
      SET status = 'approved',
          from_wallet_id = $1,
          from_wallet_name = $2,
          transfer_mode = $3,
          transaction_ref = $4,
          dispatched_by = $5,
          dispatched_by_name = $6,
          dispatched_at = CURRENT_TIMESTAMP,
          remarks = COALESCE($7, remarks),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $8
      RETURNING *
    `
    const updRes = await client.query(updQ, [
      wallet.id,
      wallet.name,
      transfer_mode || 'Internal Wallet',
      transaction_ref || null,
      req.user.id,
      req.user.name || req.user.email || 'Admin',
      remarks || null,
      id
    ])

    await client.query('COMMIT')
    res.json({
      success: true,
      message: `Funds dispatched from ${wallet.name}. Awaiting receipt confirmation by ${transfer.requesting_branch}.`,
      transfer: updRes.rows[0]
    })
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('Error dispatching fund transfer:', err)
    res.status(500).json({ error: err.message })
  } finally {
    client.release()
  }
})

// ── POST /finance/branch-transfers/:id/receive ─────────────────
// Requesting branch (or Super Admin) confirms receipt and credits wallet
router.post('/:id/receive', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  const client = await pool.connect()
  try {
    const { id } = req.params
    const { to_wallet_id, remarks } = req.body
    const isSuper = !!req.user.is_superadmin
    const userBranch = await getBranch(req)

    await client.query('BEGIN')

    const sel = await client.query('SELECT * FROM branch_fund_transfers WHERE id=$1 FOR UPDATE', [id])
    if (!sel.rows.length) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'Fund request not found.' })
    }
    const transfer = sel.rows[0]

    if (transfer.status !== 'approved') {
      await client.query('ROLLBACK')
      return res.status(400).json({ error: `Cannot receive funds. Request status is '${transfer.status}', expected 'approved'.` })
    }

    // Role check: Only requesting branch admin or super admin can acknowledge receipt
    if (!isSuper && transfer.requesting_branch.toLowerCase() !== (userBranch || '').toLowerCase()) {
      await client.query('ROLLBACK')
      return res.status(403).json({ error: `Only ${transfer.requesting_branch} branch can confirm receipt of this transfer.` })
    }

    if (!to_wallet_id) {
      await client.query('ROLLBACK')
      return res.status(400).json({ error: 'Please select a receiving wallet to credit funds.' })
    }

    const wR = await client.query('SELECT * FROM wallets WHERE id=$1', [to_wallet_id])
    if (!wR.rows.length) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'Selected destination wallet not found.' })
    }
    const wallet = wR.rows[0]
    if (!isSuper && wallet.branch.toLowerCase() !== transfer.requesting_branch.toLowerCase()) {
      await client.query('ROLLBACK')
      return res.status(400).json({ error: 'Destination wallet does not belong to the receiving branch.' })
    }

    // Credit destination wallet & record ledger entry
    const ledgerRemarks = `Inter-Branch Fund In from ${transfer.target_branch} (Req #${transfer.request_no})${transfer.customer_name ? ` for Cust: ${transfer.customer_name}` : ''}`
    await addLedgerEntry(client, {
      branch: wallet.branch,
      wallet_id: wallet.id,
      wallet_name: wallet.name,
      type: 'credit',
      amount: transfer.amount,
      remarks: remarks ? `${ledgerRemarks} | ${remarks}` : ledgerRemarks,
      ref_type: 'inter_branch_in',
      ref_id: transfer.id
    })

    // Mark as completed
    const updQ = `
      UPDATE branch_fund_transfers
      SET status = 'completed',
          to_wallet_id = $1,
          to_wallet_name = $2,
          received_by = $3,
          received_by_name = $4,
          received_at = CURRENT_TIMESTAMP,
          remarks = CASE WHEN $5::text IS NOT NULL THEN COALESCE(remarks || ' | ', '') || $5::text ELSE remarks END,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $6
      RETURNING *
    `
    const updRes = await client.query(updQ, [
      wallet.id,
      wallet.name,
      req.user.id,
      req.user.name || req.user.email || 'Admin',
      remarks || null,
      id
    ])

    await client.query('COMMIT')
    res.json({
      success: true,
      message: `Funds credited to ${wallet.name} successfully. Transfer completed!`,
      transfer: updRes.rows[0]
    })
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('Error receiving fund transfer:', err)
    res.status(500).json({ error: err.message })
  } finally {
    client.release()
  }
})

// ── POST /finance/branch-transfers/:id/reject ──────────────────
router.post('/:id/reject', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const { id } = req.params
    const { rejection_reason } = req.body
    const isSuper = !!req.user.is_superadmin
    const userBranch = await getBranch(req)

    const sel = await pool.query('SELECT * FROM branch_fund_transfers WHERE id=$1', [id])
    if (!sel.rows.length) return res.status(404).json({ error: 'Request not found.' })
    const transfer = sel.rows[0]

    if (transfer.status !== 'pending') {
      return res.status(400).json({ error: `Cannot reject request with status '${transfer.status}'.` })
    }

    if (!isSuper && transfer.target_branch.toLowerCase() !== (userBranch || '').toLowerCase()) {
      return res.status(403).json({ error: 'Only target branch or super admin can reject this request.' })
    }

    const upd = await pool.query(
      `UPDATE branch_fund_transfers
       SET status = 'rejected',
           rejection_reason = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *`,
      [rejection_reason || 'Rejected by branch admin', id]
    )

    res.json({
      success: true,
      message: 'Request rejected.',
      transfer: upd.rows[0]
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── POST /finance/branch-transfers/:id/cancel ──────────────────
router.post('/:id/cancel', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  try {
    const { id } = req.params
    const isSuper = !!req.user.is_superadmin
    const userBranch = await getBranch(req)

    const sel = await pool.query('SELECT * FROM branch_fund_transfers WHERE id=$1', [id])
    if (!sel.rows.length) return res.status(404).json({ error: 'Request not found.' })
    const transfer = sel.rows[0]

    if (transfer.status !== 'pending') {
      return res.status(400).json({ error: 'Only pending requests can be cancelled.' })
    }

    if (!isSuper && transfer.requesting_branch.toLowerCase() !== (userBranch || '').toLowerCase() && transfer.requested_by !== req.user.id) {
      return res.status(403).json({ error: 'Only the requesting branch staff or super admin can cancel this request.' })
    }

    const upd = await pool.query(
      `UPDATE branch_fund_transfers
       SET status = 'cancelled',
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [id]
    )

    res.json({
      success: true,
      message: 'Fund request cancelled.',
      transfer: upd.rows[0]
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
