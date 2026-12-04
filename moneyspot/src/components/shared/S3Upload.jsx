import React, { useState, useRef, useEffect } from 'react'
import { apiUpload } from '../../utils/api'
import { getCurrentToken } from '../../utils/tokenUtils'
import { resolveFileUrl, getFileFallbackUrls, getDownloadUrl, isPdfUrl } from '../../utils/fileUrl'

/**
 * S3Upload — reusable file upload component backed by AWS S3
 *
 * Props:
 *   label    — display label (e.g. "Aadhaar", "PAN Card Image")
 *   icon     — emoji icon
 *   value    — current URL (from parent form state)
 *   folder   — S3 key folder prefix (e.g. "moneyspot/leads")
 *   onUpload — (url) => void — called with the uploaded file URL
 *   accept   — accepted file types (default: images + PDF)
 */
export default function S3Upload({
  label,
  icon = '📎',
  value = '',
  folder = 'moneyspot/uploads',
  onUpload,
  accept = 'image/jpeg,image/png,image/webp,application/pdf',
}) {
  const [uploading, setUploading]   = useState(false)
  const [error, setError]           = useState('')
  const [fallbackIdx, setFallbackIdx] = useState(0)
  const fileRef                     = useRef(null)

  useEffect(() => { setFallbackIdx(0) }, [value])

  const handleFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    setUploading(true)
    try {
      const data = await apiUpload(`/upload?folder=${encodeURIComponent(folder)}`, file, getCurrentToken())
      onUpload(data.url)
    } catch (err) {
      setError(err.message || 'Upload failed')
    }
    setUploading(false)
    // Reset input so the same file can be re-selected
    if (fileRef.current) fileRef.current.value = ''
  }

  const handleRemove = () => {
    onUpload('')
    setError('')
  }

  const fallbackUrls = getFileFallbackUrls(value)
  const resolvedValue = fallbackUrls[fallbackIdx] || resolveFileUrl(value)
  // Determine if the value is an image or PDF (supports URLs with query strings)
  const isImage = resolvedValue && /\.(jpg|jpeg|png|webp)(\?.*)?$/i.test(resolvedValue)
  const isPdf   = resolvedValue && isPdfUrl(resolvedValue)

  return (
    <div style={{ marginBottom: 0 }}>
      {/* If a file is already uploaded, show preview */}
      {resolvedValue ? (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px',
          background: '#f0fdf4', borderRadius: 10, border: '1.5px solid #bbf7d0',
        }}>
          {isImage && (
            <a href={resolvedValue} target="_blank" rel="noopener noreferrer"
              style={{ flexShrink: 0 }}>
              <img src={resolvedValue} alt={label}
                onError={() => {
                  if (fallbackIdx + 1 < fallbackUrls.length) setFallbackIdx(i => i + 1)
                }}
                style={{ width: 40, height: 40, borderRadius: 6, objectFit: 'cover', border: '1px solid #d1d5db' }} />
            </a>
          )}
          {isPdf && (
            <span style={{ fontSize: 28, flexShrink: 0 }}>📄</span>
          )}
          {!isImage && !isPdf && (
            <span style={{ fontSize: 28, flexShrink: 0 }}>✅</span>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#059669' }}>
              {icon} {label} uploaded
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <a href={resolvedValue} target="_blank" rel="noopener noreferrer"
                style={{ fontSize: 11, color: '#6b7280', textDecoration: 'underline', wordBreak: 'break-all' }}>
                View file ↗
              </a>
              <a href={getDownloadUrl(value)} download
                style={{ fontSize: 11, color: '#402070', textDecoration: 'none', fontWeight: 700 }}>
                ⬇ Download
              </a>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button type="button" onClick={() => fileRef.current?.click()}
              style={{
                padding: '4px 10px', borderRadius: 6, border: '1px solid #d1d5db',
                background: '#fff', color: '#374151', fontSize: 11, fontWeight: 600,
                cursor: 'pointer', whiteSpace: 'nowrap',
              }}>
              🔄 Replace
            </button>
            <button type="button" onClick={handleRemove}
              style={{
                padding: '4px 10px', borderRadius: 6, border: '1px solid #fecaca',
                background: '#fef2f2', color: '#dc2626', fontSize: 11, fontWeight: 600,
                cursor: 'pointer',
              }}>
              ✕
            </button>
          </div>
          <input ref={fileRef} type="file" accept={accept} onChange={handleFile}
            style={{ display: 'none' }} />
        </div>
      ) : (
        /* No file yet — show upload button */
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
            style={{
              flex: 1, padding: '10px 14px', borderRadius: 10,
              border: '1.5px dashed rgba(64,32,112,0.3)', background: uploading ? '#f3f4f6' : '#faf8ff',
              color: uploading ? '#9ca3af' : '#402070', fontWeight: 600, fontSize: 13,
              cursor: uploading ? 'not-allowed' : 'pointer', display: 'flex',
              alignItems: 'center', justifyContent: 'center', gap: 6,
              transition: 'all 0.2s',
            }}>
            {uploading ? (
              <>
                <span style={{
                  display: 'inline-block', width: 14, height: 14, border: '2px solid #9ca3af',
                  borderTopColor: 'transparent', borderRadius: '50%',
                  animation: 's3-upload-spin 0.8s linear infinite',
                }} />
                Uploading...
              </>
            ) : (
              <>☁️ {icon} Upload {label}</>
            )}
          </button>
          <input ref={fileRef} type="file" accept={accept} onChange={handleFile}
            style={{ display: 'none' }} />
        </div>
      )}

      {error && (
        <div style={{ color: '#dc2626', fontSize: 11, marginTop: 4, fontWeight: 600 }}>
          ❌ {error}
        </div>
      )}

      {/* Spinner keyframe */}
      <style>{`
        @keyframes s3-upload-spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  )
}
