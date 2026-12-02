const express                         = require('express')
const pool                            = require('../db')
const { authMiddleware, requireRole } = require('../middleware/auth')
const { deleteFromS3 }                = require('../utils/s3')
const router                          = express.Router()

// Auto-create tables
pool.query(`
  CREATE TABLE IF NOT EXISTS careers (
    id           SERIAL PRIMARY KEY,
    title        VARCHAR(255) NOT NULL,
    department   VARCHAR(100) NOT NULL DEFAULT 'General',
    location     VARCHAR(150) NOT NULL DEFAULT 'India',
    type         VARCHAR(50)  NOT NULL DEFAULT 'Full-time',
    description  TEXT NOT NULL DEFAULT '',
    requirements TEXT DEFAULT '',
    is_active    BOOLEAN DEFAULT TRUE,
    image_url    TEXT,
    created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMP DEFAULT NOW(),
    updated_at   TIMESTAMP DEFAULT NOW()
  );
  ALTER TABLE careers ALTER COLUMN image_url TYPE TEXT;
`).catch(err => console.error('careers table init error:', err.message))

// GET /careers  (public — only active by default)
router.get('/', async (req, res) => {
  try {
    const { all } = req.query
    let q = 'SELECT * FROM careers'
    if (!all) q += ' WHERE is_active = true'
    q += ' ORDER BY created_at DESC'
    const r = await pool.query(q)
    res.json({ jobs: r.rows })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// POST /careers  (superadmin only)
router.post('/', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const { title, department, location, type, description, requirements, image_url } = req.body
    if (!title) return res.status(400).json({ error: 'title is required' })
    const r = await pool.query(
      `INSERT INTO careers (title, department, location, type, description, requirements, image_url, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [title, department || 'General', location || 'India', type || 'Full-time',
       description || '', requirements || '', image_url || null, req.user.id]
    )
    res.json({ job: r.rows[0] })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// PUT /careers/:id  (superadmin only)
router.put('/:id', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const { title, department, location, type, description, requirements, is_active, image_url } = req.body
    const r = await pool.query(
      `UPDATE careers SET title=$1, department=$2, location=$3, type=$4,
       description=$5, requirements=$6, is_active=$7, image_url=$8, updated_at=NOW()
       WHERE id=$9 RETURNING *`,
      [title, department || 'General', location || 'India', type || 'Full-time',
       description || '', requirements || '', is_active !== false, image_url || null, req.params.id]
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Job not found' })
    res.json({ job: r.rows[0] })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// PATCH /careers/:id/toggle  (superadmin only)
router.patch('/:id/toggle', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const r = await pool.query(
      'UPDATE careers SET is_active = NOT is_active, updated_at=NOW() WHERE id=$1 RETURNING *',
      [req.params.id]
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Job not found' })
    res.json({ job: r.rows[0] })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// DELETE /careers/:id  (superadmin only)
router.delete('/:id', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const r = await pool.query('DELETE FROM careers WHERE id=$1 RETURNING id, image_url', [req.params.id])
    if (!r.rows.length) return res.status(404).json({ error: 'Job not found' })
    if (r.rows[0].image_url) {
      deleteFromS3(r.rows[0].image_url).catch(err => console.error('S3 cleanup error:', err.message))
    }
    res.json({ ok: true })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

module.exports = router
