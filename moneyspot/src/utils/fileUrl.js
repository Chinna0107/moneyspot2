import config from '../config'

const isLocalHostName = (host = '') =>
  host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0'

/**
 * Resolves a stored file/photo URL so it loads reliably in both local dev
 * and EC2 production — even if an older record saved `http://localhost:3000/files/...`
 * or a relative `/files/...` / `/api/files/...` path.
 */
export function resolveFileUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return ''
  const value = rawUrl.trim()
  if (!value) return ''

  if (value.startsWith('data:') || value.startsWith('blob:')) {
    return value
  }

  const apiBase = (config.API_URL || '').replace(/\/+$/, '')

  // Relative file path -> prefix with API_URL in prod (or keep relative for Vite proxy in dev)
  if (value.startsWith('/files/') || value.startsWith('/api/files/') || value.startsWith('/upload/files/')) {
    return apiBase ? `${apiBase}${value}` : value
  }

  // Rewrite localhost URLs saved in DB when viewed from a non-localhost production domain
  try {
    const parsed = new URL(value)
    if (isLocalHostName(parsed.hostname)) {
      const targetBase = apiBase || (typeof window !== 'undefined' && !isLocalHostName(window.location.hostname) ? window.location.origin : '')
      if (targetBase) {
        return `${targetBase}${parsed.pathname}${parsed.search}`
      }
    }
  } catch {
    // non-URL string
  }

  return value
}

export function isPdfUrl(rawUrl) {
  return /\.pdf(\?.*)?$/i.test((rawUrl || '').trim())
}
