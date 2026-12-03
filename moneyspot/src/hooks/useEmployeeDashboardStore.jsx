import { createContext, useContext, useRef, useState, useCallback, useEffect } from 'react'
import { api } from '../utils/api'
import { getTokenByRole, getUserByRole } from '../utils/tokenUtils'

const CACHE_PREFIX = 'emp_dashboard_v2'
const STALE_MS = 2 * 60 * 1000 // background-refresh when cached data is older than 2 min

const Ctx = createContext(null)

const getEmployeeToken = () => getTokenByRole('employee') || getTokenByRole('admin')

const getCacheKey = () => {
  const user = getUserByRole('employee') || getUserByRole('admin')
  const uid = user?.id || 'anon'
  return `${CACHE_PREFIX}_${uid}`
}

function readCache(cacheKey) {
  try {
    const raw = sessionStorage.getItem(cacheKey)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed?.data ? parsed : null
  } catch {
    return null
  }
}

function writeCache(cacheKey, data) {
  try {
    sessionStorage.setItem(cacheKey, JSON.stringify({ data, ts: Date.now() }))
  } catch {}
}

function useEmployeeDashboardState(enabled = true) {
  const cacheKey = getCacheKey()
  const initialCache = enabled ? readCache(cacheKey) : null

  const [data, setData] = useState(initialCache?.data ?? null)
  const [loading, setLoading] = useState(enabled ? !initialCache?.data : false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  const fetchingRef = useRef(false)
  const dataRef = useRef(initialCache?.data ?? null)

  const fetchAll = useCallback(async (force = false) => {
    if (!enabled || fetchingRef.current) return null

    const token = getEmployeeToken()
    if (!token) {
      setLoading(false)
      setRefreshing(false)
      setError('Session expired. Please log in again.')
      return null
    }

    const activeKey = getCacheKey()
    const hit = readCache(activeKey)
    if (!force && hit && Date.now() - hit.ts < STALE_MS) {
      if (!dataRef.current) {
        dataRef.current = hit.data
        setData(hit.data)
      }
      setLoading(false)
      return hit.data
    }

    fetchingRef.current = true
    setError('')
    if (!hit?.data && !dataRef.current) {
      setLoading(true)
    } else {
      setRefreshing(true)
    }

    try {
      const result = await api('/dashboard/employee/full', {
        headers: { Authorization: `Bearer ${token}` },
      })
      dataRef.current = result
      setData(result)
      writeCache(activeKey, result)
      return result
    } catch (err) {
      setError(err?.message || 'Failed to load dashboard data')
      return null
    } finally {
      setLoading(false)
      setRefreshing(false)
      fetchingRef.current = false
    }
  }, [enabled])

  useEffect(() => {
    if (enabled) fetchAll()
  }, [enabled, fetchAll])

  const forceRefresh = useCallback(async () => {
    try {
      sessionStorage.removeItem(getCacheKey())
    } catch {}
    return fetchAll(true)
  }, [fetchAll])

  return { data, loading, refreshing, error, forceRefresh }
}

export function EmployeeDashboardProvider({ children }) {
  const state = useEmployeeDashboardState(true)
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>
}

export function useEmployeeDashboard({ autoFetch = true } = {}) {
  const ctx = useContext(Ctx)
  // Standalone fallback if rendered outside EmployeeDashboardProvider (never hangs on loading: true)
  const fallback = useEmployeeDashboardState(!ctx && autoFetch)
  return ctx || fallback
}
