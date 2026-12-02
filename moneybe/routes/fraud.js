const express                         = require('express')
const pool                            = require('../db')
const { authMiddleware, requireRole } = require('../middleware/auth')
const router                          = express.Router()

// Superadmin: get all fraud entries
router.get('/', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT f.*, u.name AS added_by_name
       FROM fraud_list f LEFT JOIN users u ON f.added_by = u.id
       ORDER BY f.created_at DESC`
    )
    res.json(r.rows)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Superadmin: add to fraud list
router.post('/', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  const { name, mobile, reason } = req.body
  if (!name?.trim() || !mobile?.trim()) return res.status(400).json({ error: 'Name and mobile are required' })
  if (!/^\d{10}$/.test(mobile.trim())) return res.status(400).json({ error: 'Mobile must be 10 digits' })
  try {
    const r = await pool.query(
      `INSERT INTO fraud_list (name, mobile, reason, added_by) VALUES ($1,$2,$3,$4) RETURNING *`,
      [name.trim(), mobile.trim(), reason?.trim() || null, req.user.id]
    )
    res.status(201).json(r.rows[0])
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'This mobile is already in the fraud list' })
    res.status(500).json({ error: err.message })
  }
})

// Superadmin: delete from fraud list
router.delete('/:id', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    await pool.query('DELETE FROM fraud_list WHERE id=$1', [req.params.id])
    res.json({ message: 'Removed from fraud list' })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Any authenticated user: check if mobile is in fraud list (used during onboarding)
router.get('/check/:mobile', authMiddleware, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT id, name, mobile, reason FROM fraud_list WHERE mobile=$1 LIMIT 1`,
      [req.params.mobile]
    )
    if (r.rows.length) return res.json({ fraud: true, entry: r.rows[0] })
    res.json({ fraud: false })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

module.exports = router
