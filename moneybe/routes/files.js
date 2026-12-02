const express = require('express')
const { serveS3File } = require('../utils/s3')

const router = express.Router()

// ── GET /files/{*key} ────────────────────────────────────────
// Fetches and streams (or redirects to presigned URL for) files stored in S3
router.get('/{*key}', serveS3File)

module.exports = router
