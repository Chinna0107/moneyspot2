const crypto = require('crypto')
const path = require('path')
const multer = require('multer')
const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
} = require('@aws-sdk/client-s3')
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner')

const ALLOWED_MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
}

const EXT_TO_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

const ALLOWED_EXTENSIONS = new Set(Object.keys(EXT_TO_MIME))

const getBucket = () => (process.env.AWS_S3_BUCKET || '').trim()
const getRegion = () => (process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-south-1').trim()
const getMaxFileSizeMb = () => {
  const parsed = Number(process.env.AWS_S3_MAX_FILE_SIZE_MB)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5
}

let s3ClientInstance = null

/**
 * Lazily initializes and returns the singleton AWS S3 client.
 * Uses explicit credentials if provided in env, otherwise falls back
 * to the AWS SDK default credential chain (e.g. EC2 IAM Instance Role).
 */
const getS3Client = () => {
  if (s3ClientInstance) return s3ClientInstance

  const clientConfig = { region: getRegion() }
  const accessKeyId = (process.env.AWS_ACCESS_KEY_ID || '').trim()
  const secretAccessKey = (process.env.AWS_SECRET_ACCESS_KEY || '').trim()

  if (accessKeyId && secretAccessKey) {
    clientConfig.credentials = { accessKeyId, secretAccessKey }
  }

  const endpoint = (process.env.AWS_S3_ENDPOINT || '').trim()
  if (endpoint) {
    clientConfig.endpoint = endpoint
    clientConfig.forcePathStyle = process.env.AWS_S3_FORCE_PATH_STYLE === 'true'
  }

  s3ClientInstance = new S3Client(clientConfig)
  return s3ClientInstance
}

const isS3Configured = () => Boolean(getBucket())

const assertS3Configured = () => {
  if (!getBucket()) {
    const err = new Error('AWS_S3_BUCKET is not configured in environment variables')
    err.statusCode = 500
    throw err
  }
}

const sanitizeFolder = (folder = 'moneyspot/uploads') => {
  const cleaned = String(folder || 'moneyspot/uploads')
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map((seg) => seg.replace(/[^a-zA-Z0-9_-]/g, '_'))
    .filter(Boolean)
    .join('/')

  const baseFolder = cleaned || 'moneyspot/uploads'
  const prefix = (process.env.AWS_S3_KEY_PREFIX || '')
    .trim()
    .replace(/^\/+|\/+$/g, '')

  if (prefix && !baseFolder.startsWith(`${prefix}/`) && baseFolder !== prefix) {
    return `${prefix}/${baseFolder}`
  }
  return baseFolder
}

const sanitizeKey = (rawKey) => {
  if (!rawKey) return null
  const normalized = String(rawKey)
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')

  if (!normalized || normalized.includes('\0')) return null

  const parts = normalized.split('/').filter(Boolean)
  if (parts.length === 0 || parts.some((p) => p === '.' || p === '..')) {
    return null
  }
  return parts.join('/')
}

const encodeKeyPath = (key) =>
  key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')

const isLocalOrigin = (url = '') =>
  /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(String(url).trim())

const getPublicBaseUrl = (req) => {
  const configured = (process.env.BACKEND_URL || '').trim().replace(/\/+$/, '')
  if (req) {
    const forwardedHost = (req.get('x-forwarded-host') || '').split(',')[0].trim()
    const host = forwardedHost || (req.get('host') || '').trim()
    const originOrReferer = (req.get('origin') || req.get('referer') || '').trim()
    let proto = (req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim()
    if (host && !isLocalOrigin(`http://${host}`) && /^https:\/\//i.test(originOrReferer)) {
      proto = 'https'
    }
    const reqOrigin = host ? `${proto}://${host}`.replace(/\/+$/, '') : ''

    // Ignore localhost BACKEND_URL when the incoming request arrived via a public host/domain
    if (reqOrigin && (!configured || (isLocalOrigin(configured) && !isLocalOrigin(reqOrigin)))) {
      return reqOrigin
    }
  }
  return configured
}

const buildFileUrl = (req, key) => {
  const customPublicUrl = (process.env.AWS_S3_PUBLIC_URL || '').trim().replace(/\/+$/, '')
  if (customPublicUrl) {
    return `${customPublicUrl}/${encodeKeyPath(key)}`
  }
  const baseUrl = getPublicBaseUrl(req)
  return baseUrl ? `${baseUrl}/files/${encodeKeyPath(key)}` : `/files/${encodeKeyPath(key)}`
}

const buildObjectKey = (folder, fieldname, originalname, mimetype) => {
  const cleanFolder = sanitizeFolder(folder)
  const safeField = (fieldname || 'file').replace(/[^a-zA-Z0-9_-]/g, '_')
  const origExt = path.extname(originalname || '').toLowerCase()
  const ext = ALLOWED_EXTENSIONS.has(origExt)
    ? origExt
    : ALLOWED_MIME_TO_EXT[mimetype] || '.bin'

  const uniqueSuffix = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`
  return `${cleanFolder}/${safeField}_${uniqueSuffix}${ext}`
}

const inferMimeType = (key) => {
  const ext = path.extname(key || '').toLowerCase()
  return EXT_TO_MIME[ext] || 'application/octet-stream'
}

/**
 * Extracts an S3 key from a raw key, a /files/... URL, or an S3/CloudFront URL.
 * Returns null for unrelated external URLs (e.g. legacy Cloudinary URLs).
 */
const extractKeyFromUrl = (urlOrKey) => {
  if (!urlOrKey || typeof urlOrKey !== 'string') return null
  const value = urlOrKey.trim()
  if (!value) return null

  if (!/^https?:\/\//i.test(value) && !value.startsWith('/')) {
    return sanitizeKey(value)
  }

  try {
    const pathname = value.startsWith('/')
      ? value
      : new URL(value).pathname

    for (const marker of ['/api/files/', '/upload/files/', '/customers/files/', '/files/']) {
      const idx = pathname.lastIndexOf(marker)
      if (idx !== -1) {
        const encodedKey = pathname.slice(idx + marker.length)
        return sanitizeKey(decodeURIComponent(encodedKey))
      }
    }

    const customPublicUrl = (process.env.AWS_S3_PUBLIC_URL || '').trim().replace(/\/+$/, '')
    if (customPublicUrl && value.startsWith(customPublicUrl)) {
      const remainder = value.slice(customPublicUrl.length).replace(/^\/+/, '')
      return sanitizeKey(decodeURIComponent(remainder))
    }

    const bucket = getBucket()
    if (bucket) {
      if (value.includes(`${bucket}.s3`)) {
        return sanitizeKey(decodeURIComponent(pathname.replace(/^\/+/, '')))
      }
      // Support path-style S3 URLs: https://s3.<region>.amazonaws.com/<bucket>/<key>
      const pathStylePrefix = `/${bucket}/`
      if (/^https?:\/\/s3[.-][a-z0-9-]+\.amazonaws\.com\//i.test(value) && pathname.startsWith(pathStylePrefix)) {
        return sanitizeKey(decodeURIComponent(pathname.slice(pathStylePrefix.length)))
      }
    }
  } catch {
    return null
  }

  return null
}

/**
 * Uploads an in-memory file buffer directly to S3.
 */
const uploadBufferToS3 = async ({ buffer, mimetype, folder, fieldname, originalname, req }) => {
  assertS3Configured()
  const bucket = getBucket()
  const key = buildObjectKey(folder, fieldname, originalname, mimetype)

  const putParams = {
    Bucket: bucket,
    Key: key,
    Body: buffer,
    ContentType: mimetype || inferMimeType(key),
    CacheControl: 'public, max-age=31536000, immutable',
  }

  const sse = (process.env.AWS_S3_SSE || '').trim()
  if (sse) {
    putParams.ServerSideEncryption = sse
  }

  await getS3Client().send(new PutObjectCommand(putParams))

  return {
    key,
    bucket,
    url: buildFileUrl(req, key),
    contentType: putParams.ContentType,
    size: buffer.length,
  }
}

/**
 * Generates a short-lived presigned GET URL for a private S3 object.
 */
const getPresignedFileUrl = async (rawKey, { expiresIn, download = false } = {}) => {
  assertS3Configured()
  const key = sanitizeKey(rawKey)
  if (!key) {
    const err = new Error('Invalid file key')
    err.statusCode = 400
    throw err
  }

  const defaultExpiry = Number(process.env.AWS_S3_SIGNED_URL_EXPIRES) || 900
  const ttl = Number(expiresIn) > 0 ? Number(expiresIn) : defaultExpiry
  const filename = path.basename(key).replace(/"/g, '')

  const command = new GetObjectCommand({
    Bucket: getBucket(),
    Key: key,
    ResponseContentDisposition: `${download ? 'attachment' : 'inline'}; filename="${filename}"`,
  })

  const url = await getSignedUrl(getS3Client(), command, { expiresIn: ttl })
  return { key, url, expiresIn: ttl }
}

/**
 * Deletes an object from S3 by key or file URL (best-effort safe for legacy URLs).
 */
const deleteFromS3 = async (urlOrKey) => {
  if (!isS3Configured()) return false
  const key = extractKeyFromUrl(urlOrKey)
  if (!key) return false

  await getS3Client().send(
    new DeleteObjectCommand({
      Bucket: getBucket(),
      Key: key,
    })
  )
  return true
}

/**
 * Verifies S3 bucket connectivity (for health checks on EC2).
 */
const checkS3Health = async () => {
  assertS3Configured()
  await getS3Client().send(new HeadBucketCommand({ Bucket: getBucket() }))
  return { ok: true, bucket: getBucket(), region: getRegion() }
}

/**
 * Express handler to fetch and serve a stored S3 file via /files/{*key}.
 * Supports streaming through backend (default, zero S3 CORS needed) or
 * redirecting to a short-lived presigned S3 URL (AWS_S3_SERVE_MODE=presigned).
 */
const serveS3File = async (req, res) => {
  try {
    assertS3Configured()

    const rawParam = Array.isArray(req.params.key)
      ? req.params.key.join('/')
      : req.params.key || req.params[0]

    let decodedKey = rawParam
    try {
      decodedKey = decodeURIComponent(rawParam || '')
    } catch {
      return res.status(400).json({ error: 'Malformed file path' })
    }

    const key = sanitizeKey(decodedKey)
    if (!key) {
      return res.status(400).json({ error: 'Invalid file key' })
    }

    const download = req.query.download === '1' || req.query.download === 'true'
    const serveMode = (process.env.AWS_S3_SERVE_MODE || 'stream').trim().toLowerCase()

    if (serveMode === 'presigned') {
      const { url } = await getPresignedFileUrl(key, { download })
      res.set('Cache-Control', 'private, max-age=300')
      res.set('Cross-Origin-Resource-Policy', 'cross-origin')
      res.set('Access-Control-Allow-Origin', '*')
      return res.redirect(302, url)
    }

    const bucket = getBucket()
    const getParams = {
      Bucket: bucket,
      Key: key,
    }
    if (req.headers['if-none-match']) {
      getParams.IfNoneMatch = req.headers['if-none-match']
    }

    let s3Obj
    try {
      s3Obj = await getS3Client().send(new GetObjectCommand(getParams))
    } catch (primaryErr) {
      // Fallback for keys accidentally saved with/without a legacy `<bucket>/` prefix
      const isNotFound = primaryErr.name === 'NoSuchKey' || primaryErr.$metadata?.httpStatusCode === 404
      if (!isNotFound || !bucket) throw primaryErr
      const bucketPrefix = `${bucket}/`
      const altKey = key.startsWith(bucketPrefix) ? key.slice(bucketPrefix.length) : `${bucketPrefix}${key}`
      if (!altKey) throw primaryErr
      s3Obj = await getS3Client().send(new GetObjectCommand({ ...getParams, Key: altKey }))
    }
    const filename = path.basename(key).replace(/"/g, '')

    res.set('Content-Type', s3Obj.ContentType || inferMimeType(key))
    if (s3Obj.ContentLength != null) res.set('Content-Length', String(s3Obj.ContentLength))
    if (s3Obj.ETag) res.set('ETag', s3Obj.ETag)
    if (s3Obj.LastModified) res.set('Last-Modified', s3Obj.LastModified.toUTCString())
    res.set('Cache-Control', 'public, max-age=31536000, immutable')
    res.set('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${filename}"`)
    res.set('Cross-Origin-Resource-Policy', 'cross-origin')
    res.set('Access-Control-Allow-Origin', '*')
    res.set('X-Content-Type-Options', 'nosniff')

    if (!s3Obj.Body) {
      return res.status(404).json({ error: 'File body empty' })
    }

    const bodyStream = s3Obj.Body
    const cleanup = () => {
      if (typeof bodyStream.destroy === 'function' && !bodyStream.destroyed) {
        bodyStream.destroy()
      }
    }
    res.on('close', cleanup)
    bodyStream.on('error', (streamErr) => {
      console.error('S3 stream error:', streamErr.message)
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to stream file from S3' })
      } else {
        res.end()
      }
    })
    bodyStream.pipe(res)
  } catch (err) {
    if (err.$metadata?.httpStatusCode === 304) {
      return res.status(304).end()
    }
    if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) {
      return res.status(404).json({ error: 'File not found' })
    }
    if (err.name === 'AccessDenied' || err.$metadata?.httpStatusCode === 403) {
      console.error(`S3 GetObject AccessDenied [bucket=${getBucket()}]:`, err.message)
      return res.status(403).json({ error: 'S3 access denied — verify IAM s3:GetObject permission' })
    }
    console.error(`S3 fetch error [bucket=${getBucket()}]:`, err.message)
    return res.status(err.statusCode || 500).json({ error: err.message || 'Failed to fetch file' })
  }
}

/**
 * Creates a Multer-compatible uploader backed by memoryStorage + AWS S3.
 * Populates file.path, file.location, file.key, and file.filename on uploaded files
 * so downstream route handlers can read req.file.path / req.files[name][0].path unchanged.
 */
const createS3Uploader = (folderOrResolver = 'moneyspot/uploads') => {
  const maxMb = getMaxFileSizeMb()

  const multerInstance = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMb * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      const mime = (file.mimetype || '').toLowerCase()
      const ext = path.extname(file.originalname || '').toLowerCase()
      if (!ALLOWED_MIME_TO_EXT[mime] || (ext && !ALLOWED_EXTENSIONS.has(ext))) {
        const err = new Error('Invalid file type. Allowed: JPG, JPEG, PNG, WEBP, PDF, DOC, DOCX.')
        err.statusCode = 400
        return cb(err)
      }
      cb(null, true)
    },
  })

  const resolveFolder = (req) =>
    typeof folderOrResolver === 'function' ? folderOrResolver(req) : folderOrResolver

  const attachS3File = async (req, file, folder) => {
    const uploaded = await uploadBufferToS3({
      buffer: file.buffer,
      mimetype: file.mimetype,
      folder,
      fieldname: file.fieldname,
      originalname: file.originalname,
      req,
    })
    file.path = uploaded.url
    file.location = uploaded.url
    file.key = uploaded.key
    file.filename = uploaded.key
    file.bucket = uploaded.bucket
    delete file.buffer
  }

  const wrap = (multerMiddleware) => (req, res, next) => {
    multerMiddleware(req, res, async (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ error: `File too large. Max ${maxMb} MB.` })
        }
        return res.status(err.statusCode || 400).json({ error: err.message || 'Upload failed' })
      }

      try {
        const folder = resolveFolder(req)
        const tasks = []

        if (req.file) {
          tasks.push(attachS3File(req, req.file, folder))
        }
        if (Array.isArray(req.files)) {
          for (const file of req.files) {
            tasks.push(attachS3File(req, file, folder))
          }
        } else if (req.files && typeof req.files === 'object') {
          for (const group of Object.values(req.files)) {
            if (Array.isArray(group)) {
              for (const file of group) {
                tasks.push(attachS3File(req, file, folder))
              }
            }
          }
        }

        if (tasks.length > 0) {
          await Promise.all(tasks)
        }
        next()
      } catch (uploadErr) {
        console.error('S3 upload error:', uploadErr.message)
        return res.status(uploadErr.statusCode || 500).json({
          error: uploadErr.message || 'Failed to upload file to S3',
        })
      }
    })
  }

  return {
    single: (fieldName) => wrap(multerInstance.single(fieldName)),
    fields: (fieldSpecs) => wrap(multerInstance.fields(fieldSpecs)),
    array: (fieldName, maxCount) => wrap(multerInstance.array(fieldName, maxCount)),
  }
}

// Default KYC uploader (matches previous utils/cloudinary.js export shape)
const upload = createS3Uploader('moneyspot/kyc')

module.exports = {
  upload,
  createS3Uploader,
  uploadBufferToS3,
  getPresignedFileUrl,
  deleteFromS3,
  serveS3File,
  checkS3Health,
  isS3Configured,
  extractKeyFromUrl,
  sanitizeFolder,
  sanitizeKey,
}
