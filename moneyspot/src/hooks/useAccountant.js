import { useState, useEffect, useCallback } from 'react'
import config from '../config'
import { getCurrentToken } from '../utils/tokenUtils'

const cache = new Map()

export function useAccountantFetch(endpoint, { immediate = true } = {}) {
  const cached = cache.get(endpoint)
  const [data, setData] = useState(cached ?? null)
  const [loading, setLoading] = useState(!cached && immediate)

  const refetch = useCallback(async () => {
    if (!endpoint) return
    if (!cache.has(endpoint)) setLoading(true)
    try {
      const res = await fetch(`${config.API_URL}${endpoint}`, {
        headers: { Authorization: `Bearer ${getCurrentToken()}` }
      })
      if (res.ok) {
        const json = await res.json()
        cache.set(endpoint, json)
        setData(json)
      }
    } catch (_) {}
    finally { setLoading(false) }
  }, [endpoint])

  useEffect(() => {
    if (immediate) refetch()
  }, [immediate, refetch])

  return { data, loading, refetch }
}

export function invalidateAccountantCache(prefix = '') {
  for (const key of cache.keys()) {
    if (!prefix || key.startsWith(prefix)) cache.delete(key)
  }
}
