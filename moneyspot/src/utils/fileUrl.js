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

const BACKEND_FILE_MARKERS = ['/api/files/', '/upload/files/', '/customers/files/', '/files/']

function extractNormalizedFileKey(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return ''
  const value = rawUrl.trim()
  if (!value || value.startsWith('data:') || value.startsWith('blob:')) return ''

  for (const marker of BACKEND_FILE_MARKERS) {
    if (value.startsWith(marker)) {
      return value.slice(marker.length)
    }
  }
  if (!/^https?:\/\//i.test(value) && value.startsWith('moneyspot/')) {
    return value
  }
  try {
    const parsed = new URL(value)
    const pathname = parsed.pathname || ''
    for (const marker of BACKEND_FILE_MARKERS) {
      const idx = pathname.indexOf(marker)
      if (idx !== -1) {
        const keyPart = pathname.slice(idx + marker.length)
        if (keyPart) return `${keyPart}${parsed.search || ''}`
      }
    }
    const s3Key = extractS3KeyFromS3Url(parsed)
    if (s3Key) return s3Key
  } catch {
    // ignore non-URL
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

  // Relative customer avatar paths
  if (/^\/(api\/)?customers\/[^/]+\/avatar(?:\?.*)?$/i.test(value)) {
    return buildBackendPath(value)
  }

  const keyPart = extractNormalizedFileKey(value)
  if (keyPart) {
    return buildBackendPath(`/files/${keyPart}`)
  }

  try {
    const parsed = new URL(value)
    const pathname = parsed.pathname || ''

    // Rewrite customer avatar URLs across localhost/stale hosts
    if (/^\/(api\/)?customers\/[^/]+\/avatar$/i.test(pathname)) {
      return buildBackendPath(`${pathname}${parsed.search || ''}`)
    }

    if (isLocalHostName(parsed.hostname) || STALE_BACKEND_HOSTS.has(parsed.hostname.toLowerCase())) {
      return buildBackendPath(`${pathname}${parsed.search || ''}`)
    }
  } catch {
    // non-URL string
  }

  return value
}

/**
 * Returns ordered candidate URLs for loading an S3 file across any proxy topology
 * (`/files/`, `/customers/files/`, `/upload/files/`, `/api/files/`, plus original).
 */
export function getFileFallbackUrls(rawUrl) {
  const primary = resolveFileUrl(rawUrl)
  if (!primary) return []
  if (primary.startsWith('data:') || primary.startsWith('blob:')) return [primary]

  const candidates = [primary]
  const keyPart = extractNormalizedFileKey(rawUrl) || extractNormalizedFileKey(primary)
  if (keyPart) {
    candidates.push(
      buildBackendPath(`/customers/files/${keyPart}`),
      buildBackendPath(`/upload/files/${keyPart}`),
      buildBackendPath(`/api/files/${keyPart}`),
      buildBackendPath(`/files/${keyPart}`)
    )
  }
  if (typeof rawUrl === 'string' && rawUrl.trim()) {
    candidates.push(rawUrl.trim())
  }
  return Array.from(new Set(candidates.filter(Boolean)))
}

export function handleImageFallback(e, rawUrl, onAllFailed) {
  const img = e?.currentTarget
  if (!img) return
  const candidates = getFileFallbackUrls(rawUrl)
  const tried = Number(img.dataset.fbIdx || '0')
  const nextIdx = tried + 1
  if (nextIdx < candidates.length) {
    img.dataset.fbIdx = String(nextIdx)
    img.src = candidates[nextIdx]
    return
  }
  if (onAllFailed) onAllFailed(img)
}

const AVATAR_URL_PATH_RE = /^\/(api\/)?(files|upload\/files|customers)\//i

export function resolveAvatarUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return ''
  const value = rawUrl.trim()
  if (!value) return ''
  if (value.startsWith('data:') || value.startsWith('blob:')) return value
  // Note: raw JPEG base64 strings start with "/9j/", so only treat known route prefixes or http(s) URLs as URLs
  if (/^https?:\/\//i.test(value) || value.startsWith('//') || AVATAR_URL_PATH_RE.test(value) || value.startsWith('moneyspot/')) {
    return resolveFileUrl(value)
  }
  const mime = value.startsWith('iVBOR') ? 'image/png' : value.startsWith('UklGR') ? 'image/webp' : 'image/jpeg'
  return `data:${mime};base64,${value}`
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
