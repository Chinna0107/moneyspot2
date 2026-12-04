import config from '../config'

const isLocalHostName = (host = '') =>
  host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0'

const STALE_BACKEND_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  'moneyspotbe.onrender.com',
])

function buildBackendPath(subPath) {
  const apiBase = (config.API_URL || '').replace(/\/+$/, '')
  const cleanSub = subPath.startsWith('/') ? subPath : `/${subPath}`
  if (!apiBase) return cleanSub
  // Avoid /api/api/files/... when VITE_API_URL itself ends with /api
  if (apiBase.endsWith('/api') && cleanSub.startsWith('/api/')) {
    return `${apiBase}${cleanSub.slice(4)}`
  }
  return `${apiBase}${cleanSub}`
}

function extractS3KeyFromS3Url(parsed) {
  const host = (parsed.hostname || '').toLowerCase()
  const path = parsed.pathname || ''
  // Virtual-hosted style: <bucket>.s3.<region>.amazonaws.com/<key> or <bucket>.s3.amazonaws.com/<key>
  if (/\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/i.test(host)) {
    return path.replace(/^\/+/, '')
  }
  // Path style: s3.<region>.amazonaws.com/<bucket>/<key>
  if (/^s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/i.test(host)) {
    const trimmed = path.replace(/^\/+/, '')
    const slashIdx = trimmed.indexOf('/')
    return slashIdx > 0 ? trimmed.slice(slashIdx + 1) : ''
  }
  return ''
}

/**
 * Resolves a stored file/photo URL so it loads reliably in local dev and EC2 production —
 * including relative `/files/...`, stale Render/localhost URLs, and private S3 URLs.
 */
export function resolveFileUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return ''
  const value = rawUrl.trim()
  if (!value) return ''

  if (value.startsWith('data:') || value.startsWith('blob:')) {
    return value
  }

  // Relative backend routes (/files/..., /api/files/..., /upload/files/..., /customers/:id/avatar)
  if (
    value.startsWith('/files/') ||
    value.startsWith('/api/files/') ||
    value.startsWith('/upload/files/') ||
    /^\/(api\/)?customers\/[^/]+\/avatar(?:\?.*)?$/i.test(value)
  ) {
    const normalized = value.startsWith('/files/')
      ? `/api${value}`
      : value.startsWith('/upload/files/')
      ? value.replace('/upload/files/', '/api/files/')
      : value
    return buildBackendPath(normalized)
  }

  // Bare S3 key (e.g. moneyspot/kyc/aadhar_...)
  if (!/^https?:\/\//i.test(value) && value.startsWith('moneyspot/')) {
    return buildBackendPath(`/api/files/${value}`)
  }

  try {
    const parsed = new URL(value)
    const pathname = parsed.pathname || ''

    // Rewrite any backend file route (/api/files/..., /files/..., /upload/files/...) to the active backend
    for (const marker of ['/api/files/', '/upload/files/', '/files/']) {
      const idx = pathname.indexOf(marker)
      if (idx !== -1) {
        const keyPart = pathname.slice(idx + marker.length)
        if (keyPart) {
          return buildBackendPath(`/api/files/${keyPart}${parsed.search || ''}`)
        }
      }
    }

    // Rewrite customer avatar URLs across localhost/stale hosts
    if (/^\/(api\/)?customers\/[^/]+\/avatar$/i.test(pathname)) {
      return buildBackendPath(`${pathname}${parsed.search || ''}`)
    }

    // Route direct AWS S3 URLs through backend /api/files proxy so private S3 buckets preview cleanly
    const s3Key = extractS3KeyFromS3Url(parsed)
    if (s3Key) {
      return buildBackendPath(`/api/files/${s3Key}`)
    }

    if (isLocalHostName(parsed.hostname) || STALE_BACKEND_HOSTS.has(parsed.hostname.toLowerCase())) {
      return buildBackendPath(`${pathname}${parsed.search || ''}`)
    }
  } catch {
    // non-URL string
  }

  return value
}

export function resolveAvatarUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return ''
  const value = rawUrl.trim()
  if (!value) return ''
  if (value.startsWith('data:') || value.startsWith('blob:')) return value
  if (value.startsWith('http://') || value.startsWith('https://') || value.startsWith('/')) {
    return resolveFileUrl(value)
  }
  return `data:image/jpeg;base64,${value}`
}

export function getDownloadUrl(rawUrl) {
  const resolved = resolveFileUrl(rawUrl)
  if (!resolved) return ''
  if (resolved.includes('/files/')) {
    return resolved.includes('?') ? `${resolved}&download=1` : `${resolved}?download=1`
  }
  return resolved
}

export function isPdfUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false
  const value = rawUrl.trim()
  if (value.startsWith('data:application/pdf')) return true
  const pathOnly = value.split('?')[0].split('#')[0]
  return /\.pdf$/i.test(pathOnly)
}
