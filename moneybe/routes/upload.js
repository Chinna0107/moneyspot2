const express = require('express')
const { authMiddleware, requireRole } = require('../middleware/auth')
const {
  createS3Uploader,
  getPresignedFileUrl,
  deleteFromS3,
  extractKeyFromUrl,
} = require('../utils/s3')

const router = express.Router()

// Dynamic S3 uploader (folder set per-request via ?folder=...)
const dynamicUpload = createS3Uploader((req) => req.query.folder || 'moneyspot/uploads')

// ── POST /upload?folder=moneyspot/leads ──────────────────────
// Accepts multipart/form-data with a single field named "file"
router.post('/', authMiddleware, dynamicUpload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file provided' })
  }

  res.json({
    url: req.file.path,
    key: req.file.key,
    public_id: req.file.key,
  })
})

// ── GET /upload/signed-url?key=...&download=1 ────────────────
// Returns a short-lived presigned S3 GET URL for a stored file
router.get('/signed-url', authMiddleware, async (req, res) => {
  try {
    const raw = req.query.key || req.query.url
    const key = extractKeyFromUrl(raw) || raw
    if (!key) return res.status(400).json({ error: 'key or url query param is required' })

    const download = req.query.download === '1' || req.query.download === 'true'
    const result = await getPresignedFileUrl(key, { download })
    res.json(result)
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message })
  }
})

// ── DELETE /upload ───────────────────────────────────────────
// Deletes a stored file from S3 by key or URL (admin / superadmin only)
router.delete('/', authMiddleware, requireRole('is_admin', 'is_superadmin'), async (req, res) => {
  try {
    const target = req.body?.key || req.body?.url || req.query.key || req.query.url
    if (!target) return res.status(400).json({ error: 'key or url is required' })

    const deleted = await deleteFromS3(target)
    res.json({ ok: true, deleted })
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message })
  }
})

module.exports = router
