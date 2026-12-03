const jwt   = require('jsonwebtoken')
const redis = require('../redis')
const pool  = require('../db')

const SECRET = process.env.JWT_SECRET || 'moneyspot_secret'
const BRANCH_CACHE_TTL = 120

const signToken = (payload) =>
  jwt.sign(payload, SECRET, { expiresIn: '8h' })

const authMiddleware = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1]
  if (!token) return res.status(401).json({ error: 'No token provided' })

  try {
    try {
      const blacklisted = await redis.get(`blacklist:${token}`)
      if (blacklisted) return res.status(401).json({ error: 'Token expired, please login again' })
    } catch (_) {} // Redis unavailable — skip blacklist check

    const decoded = jwt.verify(token, SECRET)
    if (decoded.id) {
      const branchCacheKey = `user:branch:${decoded.id}`
      let branch = null
      let cacheHit = false
      try {
        const hit = await redis.get(branchCacheKey)
        if (hit !== null) {
          branch = hit === '__NULL__' ? null : hit
          cacheHit = true
        }
      } catch (_) {}

      if (!cacheHit) {
        const r = await pool.query('SELECT branch FROM users WHERE id=$1', [decoded.id])
        if (r.rows.length) {
          branch = r.rows[0].branch ?? null
          redis.setex(branchCacheKey, BRANCH_CACHE_TTL, branch === null ? '__NULL__' : branch).catch(() => {})
        }
      }
      if (branch !== null || cacheHit) {
        decoded.branch = branch
      }
    }
    req.user = decoded
    next()
  } catch (err) {
    console.error('authMiddleware error:', err.message)
    res.status(401).json({ error: 'Invalid or expired token' })
  }
}

const requireRole = (...roles) => (req, res, next) => {
  if (req.user.is_superadmin === true) return next()
  const hasRole = roles.some(r => req.user[r] === true)
  if (!hasRole) {
    return res.status(403).json({ error: 'Access denied' })
  }
  next()
}

module.exports = { signToken, authMiddleware, requireRole }
