const Redis = require('ioredis')
require('dotenv').config()

let redis = null

// Only connect if REDIS_URL is explicitly set (not localhost fallback in production)
const redisUrl = process.env.REDIS_URL
if (redisUrl && !redisUrl.includes('localhost')) {
  try {
    redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
      connectTimeout: 3000,
    })
    redis.on('connect', () => console.log('✅ Redis connected'))
    redis.on('error', () => {})  // suppress repeated errors
  } catch (_) { redis = null }
}

// In-memory fallback cache (used when Redis unavailable)
const memCache = new Map()

const safeRedis = {
  get: async (key) => {
    try { if (redis) return await redis.get(key) } catch (_) {}
    const entry = memCache.get(key)
    if (!entry) return null
    if (Date.now() > entry.exp) { memCache.delete(key); return null }
    return entry.val
  },
  setex: async (key, ttl, val) => {
    try { if (redis) return await redis.setex(key, ttl, val) } catch (_) {}
    memCache.set(key, { val, exp: Date.now() + ttl * 1000 })
  },
  del: async (key) => {
    try { if (redis) return await redis.del(key) } catch (_) {}
    memCache.delete(key)
  },
  delPattern: async (pattern) => {
    const prefix = pattern.replace('*', '')
    for (const k of memCache.keys()) {
      if (k.startsWith(prefix)) memCache.delete(k)
    }
    if (!redis) return
    try {
      const keys = []
      let cursor = '0'
      do {
        const [nextCursor, batch] = await redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 200)
        cursor = nextCursor
        if (batch && batch.length) keys.push(...batch)
      } while (cursor !== '0')
      if (keys.length) await redis.del(...keys)
    } catch (_) {}
  },
  ping: async () => {
    try { if (redis) return await redis.ping() } catch (_) {}
    return 'PONG'
  },
}

module.exports = safeRedis
