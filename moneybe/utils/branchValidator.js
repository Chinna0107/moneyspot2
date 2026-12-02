const pool = require('../db')

// Cache for valid branches (refreshed every 5 minutes)
let branchCache = null
let cacheTime = 0
const CACHE_TTL = 300000 // 5 minutes

/**
 * Get all valid active branches from database
 */
const getValidBranches = async () => {
  const now = Date.now()
  if (branchCache && (now - cacheTime) < CACHE_TTL) {
    return branchCache
  }
  
  const result = await pool.query('SELECT name FROM branches WHERE is_active=TRUE ORDER BY name')
  branchCache = result.rows.map(r => r.name)
  cacheTime = now
  return branchCache
}

/**
 * Validate and normalize branch name
 * Returns the exact branch name from DB or throws error
 */
const validateBranch = async (branchName) => {
  if (!branchName?.trim()) {
    throw new Error('Branch name is required')
  }
  
  const validBranches = await getValidBranches()
  const normalized = branchName.trim()
  
  // Exact match (case-sensitive)
  const exactMatch = validBranches.find(b => b === normalized)
  if (exactMatch) return exactMatch
  
  // Case-insensitive match
  const caseInsensitiveMatch = validBranches.find(
    b => b.toLowerCase() === normalized.toLowerCase()
  )
  if (caseInsensitiveMatch) return caseInsensitiveMatch
  
  // No match found
  throw new Error(
    `Invalid branch '${normalized}'. Valid branches: ${validBranches.join(', ')}`
  )
}

/**
 * Middleware to validate branch in request body
 */
const validateBranchMiddleware = async (req, res, next) => {
  try {
    if (req.body.branch) {
      req.body.branch = await validateBranch(req.body.branch)
    }
    next()
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
}

/**
 * Clear branch cache (call after adding/updating branches)
 */
const clearBranchCache = () => {
  branchCache = null
  cacheTime = 0
}

module.exports = {
  getValidBranches,
  validateBranch,
  validateBranchMiddleware,
  clearBranchCache,
}
