const { Pool, types } = require('pg')
require('dotenv').config()

// DB stores TIMESTAMP WITHOUT TIME ZONE in UTC.
// By default the pg driver parses it as local time — wrong on IST servers.
// Override: return raw ISO string so JS Date() treats it as UTC correctly.
types.setTypeParser(1114, (str) => str + 'Z') // TIMESTAMP
types.setTypeParser(1184, (str) => str)        // TIMESTAMPTZ (keep as-is)

const isLocalHost = (host = '') => {
  const normalized = String(host).trim().toLowerCase()
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized.startsWith('/')
  )
}

const resolveSslConfig = (connectionString = '', host = '') => {
  const envSsl = (process.env.DB_SSL || '').trim().toLowerCase()
  if (envSsl === 'false' || envSsl === '0' || envSsl === 'disable') return false
  if (envSsl === 'true' || envSsl === '1' || envSsl === 'require') {
    return { rejectUnauthorized: false }
  }

  const url = String(connectionString || '')
  if (/sslmode=disable/i.test(url)) return false
  if (/sslmode=(require|verify-ca|verify-full)|[?&]ssl=true/i.test(url)) {
    return { rejectUnauthorized: false }
  }

  if (host) {
    return isLocalHost(host) ? false : { rejectUnauthorized: false }
  }

  try {
    if (url) {
      const parsed = new URL(url)
      return isLocalHost(parsed.hostname) ? false : { rejectUnauthorized: false }
    }
  } catch (_) {
    if (/(?:^|[@/])(localhost|127\.0\.0\.1|::1)(?:[:/]|$)/i.test(url)) {
      return false
    }
  }

  // Default to no SSL when no remote URL is provided (safe for local EC2 PostgreSQL)
  return false
}

const connectionString = (process.env.DATABASE_URL || '').trim()
const poolConfig = connectionString
  ? {
      connectionString,
      ssl: resolveSslConfig(connectionString),
    }
  : {
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT) || 5432,
      database: process.env.DB_NAME || 'moneyspot',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || '',
      ssl: resolveSslConfig('', process.env.DB_HOST || '127.0.0.1'),
    }

const pool = new Pool({
  ...poolConfig,
  max: Number(process.env.DB_POOL_MAX) || 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 30000,
})

// Ensure every session operates in UTC so TIMESTAMP WITHOUT TIME ZONE stays consistent
pool.on('connect', (client) => {
  client.query("SET TIME ZONE 'UTC'").catch((err) => {
    console.error('Failed to set PostgreSQL session timezone to UTC:', err.message)
  })
})

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err.message)
})

pool.resolveSslConfig = resolveSslConfig

module.exports = pool
