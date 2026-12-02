const express                         = require('express')
const pool                            = require('../db')
const { authMiddleware, requireRole } = require('../middleware/auth')
const { deleteFromS3 }                = require('../utils/s3')
const router                          = express.Router()

// Auto-create tables
pool.query(`
  CREATE TABLE IF NOT EXISTS gallery (
    id          SERIAL PRIMARY KEY,
    image_url   TEXT NOT NULL,
    title       VARCHAR(255) NOT NULL DEFAULT '',
    tag         VARCHAR(100) NOT NULL DEFAULT 'General',
    description TEXT DEFAULT '',
    uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMP DEFAULT NOW(),
    updated_at  TIMESTAMP DEFAULT NOW()
  );
`).catch(err => console.error('gallery table init error:', err.message))

// GET /gallery  (public)
router.get('/', async (req, res) => {
  try {
    const { tag } = req.query
    let q = 'SELECT id, image_url, title, tag, description, created_at FROM gallery'
    const params = []
    if (tag && tag !== 'all') { q += ' WHERE tag = $1'; params.push(tag) }
    q += ' ORDER BY created_at DESC'
    const r = await pool.query(q, params)
    res.json({ photos: r.rows })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// GET /gallery/tags  (public)
router.get('/tags', async (req, res) => {
  try {
    const r = await pool.query('SELECT DISTINCT tag FROM gallery ORDER BY tag')
    res.json({ tags: r.rows.map(t => t.tag) })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// POST /gallery  (superadmin only)
router.post('/', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const { image_url, title, tag, description } = req.body
    if (!image_url) return res.status(400).json({ error: 'image_url is required' })
    const r = await pool.query(
      `INSERT INTO gallery (image_url, title, tag, description, uploaded_by)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [image_url, title || '', tag || 'General', description || '', req.user.id]
    )
    res.json({ photo: r.rows[0] })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// PUT /gallery/:id  (superadmin only)
router.put('/:id', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const { title, tag, description } = req.body
    const r = await pool.query(
      `UPDATE gallery SET title=$1, tag=$2, description=$3, updated_at=NOW()
       WHERE id=$4 RETURNING *`,
      [title || '', tag || 'General', description || '', req.params.id]
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Photo not found' })
    res.json({ photo: r.rows[0] })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// DELETE /gallery/:id  (superadmin only)
router.delete('/:id', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const r = await pool.query('DELETE FROM gallery WHERE id=$1 RETURNING id, image_url', [req.params.id])
    if (!r.rows.length) return res.status(404).json({ error: 'Photo not found' })
    if (r.rows[0].image_url) {
      deleteFromS3(r.rows[0].image_url).catch(err => console.error('S3 cleanup error:', err.message))
    }
    res.json({ ok: true })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

module.exports = router
