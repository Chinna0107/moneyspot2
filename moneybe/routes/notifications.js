const express                         = require('express')
const jwt                             = require('jsonwebtoken')
const pool                            = require('../db')
const { authMiddleware, requireRole } = require('../middleware/auth')
const router                          = express.Router()

const SECRET  = process.env.JWT_SECRET || 'moneyspot_secret'
const clients = new Map()

const canAccess = (user) => user.is_superadmin || user.is_admin || user.is_employee

// Init tables
pool.query(`
  CREATE TABLE IF NOT EXISTS notifications (
    id         SERIAL PRIMARY KEY,
    title      VARCHAR(255) NOT NULL,
    message    TEXT NOT NULL,
    target     VARCHAR(20) NOT NULL DEFAULT 'all',
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS notification_reads (
    user_id         INTEGER REFERENCES users(id) ON DELETE CASCADE,
    notification_id INTEGER REFERENCES notifications(id) ON DELETE CASCADE,
    read_at         TIMESTAMP DEFAULT NOW(),
    PRIMARY KEY (user_id, notification_id)
  );
`).catch(err => console.error('notifications init error:', err.message))

// Push to relevant SSE clients based on target
const pushToTargeted = (notification) => {
  const data = `data: ${JSON.stringify(notification)}\n\n`
  clients.forEach((res, userId) => {
    const user = res._user
    if (!user) return
    if (notification.target === 'all') { try { res.write(data) } catch (_) {} }
    else if (notification.target === 'admin'    && (user.is_admin || user.is_superadmin)) { try { res.write(data) } catch (_) {} }
    else if (notification.target === 'employee' && user.is_employee && !user.is_admin)    { try { res.write(data) } catch (_) {} }
  })
}

// SSE subscribe — token via query param (EventSource can't set headers)
router.get('/subscribe', async (req, res) => {
  const token = req.query.token
  if (!token) return res.status(401).end()

  let user
  try {
    user = jwt.verify(token, SECRET)
    try {
      const ur = await pool.query('SELECT branch, is_admin, is_superadmin, is_employee FROM users WHERE id=$1', [user.id])
      if (ur.rows.length) {
        user.branch        = ur.rows[0].branch
        user.is_admin      = ur.rows[0].is_admin
        user.is_superadmin = ur.rows[0].is_superadmin
        user.is_employee   = ur.rows[0].is_employee
      }
    } catch (_) { /* use token claims if DB fails */ }
  } catch { return res.status(401).end() }

  if (!canAccess(user)) return res.status(403).end()

  res.setHeader('Content-Type',  'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection',    'keep-alive')
  res.flushHeaders()

  const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 25000)
  res._user = user  // store user on response for targeted push
  clients.set(user.id, res)

  req.on('close', () => {
    clearInterval(heartbeat)
    clients.delete(user.id)
  })
})

// GET all notifications with read status — filtered by target
router.get('/', authMiddleware, async (req, res) => {
  if (!canAccess(req.user)) return res.status(403).json({ error: 'Access denied' })
  try {
    // Build target filter: employee (non-admin) sees 'all' + 'employee'; admin sees 'all' + 'admin'
    let targetFilter
    if (req.user.is_superadmin) {
      targetFilter = `n.target IN ('all', 'admin', 'employee')`
    } else if (req.user.is_admin) {
      targetFilter = `n.target IN ('all', 'admin')`
    } else {
      targetFilter = `n.target IN ('all', 'employee')`
    }
    const r = await pool.query(`
      SELECT n.*, u.name AS sent_by,
        CASE WHEN nr.user_id IS NOT NULL THEN TRUE ELSE FALSE END AS is_read
      FROM notifications n
      LEFT JOIN users u ON n.created_by = u.id
      LEFT JOIN notification_reads nr ON nr.notification_id = n.id AND nr.user_id = $1
      WHERE ${targetFilter}
      ORDER BY n.created_at DESC LIMIT 50
    `, [req.user.id])
    res.json(r.rows)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// POST — superadmin only
router.post('/', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  const { title, message, target = 'all', image_url } = req.body
  if (!title?.trim() || !message?.trim())
    return res.status(400).json({ error: 'Title and message are required' })
  if (!['all', 'admin', 'employee'].includes(target))
    return res.status(400).json({ error: 'Target must be all, admin, or employee' })
  try {
    const r = await pool.query(
      `INSERT INTO notifications (title, message, target, image_url, created_by)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [title.trim(), message.trim(), target, image_url?.trim() || null, req.user.id]
    )
    const notif = { ...r.rows[0], sent_by: req.user.name }
    pushToTargeted(notif)
    res.status(201).json(notif)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// PATCH mark all read — must be before /:id/read
router.patch('/read-all', authMiddleware, async (req, res) => {
  if (!canAccess(req.user)) return res.status(403).json({ error: 'Access denied' })
  try {
    let targetFilter
    if (req.user.is_superadmin)     targetFilter = `n.target IN ('all','admin','employee')`
    else if (req.user.is_admin)     targetFilter = `n.target IN ('all','admin')`
    else                            targetFilter = `n.target IN ('all','employee')`
    await pool.query(`
      INSERT INTO notification_reads (user_id, notification_id)
      SELECT $1, n.id FROM notifications n
      WHERE ${targetFilter}
        AND NOT EXISTS (
          SELECT 1 FROM notification_reads nr
          WHERE nr.user_id = $1 AND nr.notification_id = n.id
        )
    `, [req.user.id])
    res.json({ success: true })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// PATCH mark single read
router.patch('/:id/read', authMiddleware, async (req, res) => {
  if (!canAccess(req.user)) return res.status(403).json({ error: 'Access denied' })
  try {
    await pool.query(
      `INSERT INTO notification_reads (user_id, notification_id)
       VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [req.user.id, req.params.id]
    )
    res.json({ success: true })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// DELETE — superadmin only
router.delete('/:id', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const r = await pool.query('DELETE FROM notifications WHERE id=$1 RETURNING image_url', [req.params.id])
    if (r.rows[0]?.image_url) {
      deleteFromS3(r.rows[0].image_url).catch(err => console.error('S3 cleanup error:', err.message))
    }
    res.json({ message: 'Deleted' })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── Upload general image to S3 ──────────────────────────────
const { createS3Uploader, deleteFromS3 } = require('../utils/s3')
const notifUpload = createS3Uploader('moneyspot/notifications')

router.post('/upload-image', authMiddleware, requireRole('is_superadmin'),
  notifUpload.single('image'),
  (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' })
    res.json({ url: req.file.path, key: req.file.key })
  }
)

module.exports = router
