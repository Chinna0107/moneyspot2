import { useState, useEffect, useCallback, useRef } from 'react'
import { api } from '../utils/api'
import { getTokenByRole, getUserByRole } from '../utils/tokenUtils'
import { cacheGet, cacheSet, cacheClear, TTL } from '../utils/cache'

const empHeaders = () => ({ Authorization: `Bearer ${getTokenByRole('employee') || getTokenByRole('admin')}` })
const adminHeaders = () => ({ Authorization: `Bearer ${getTokenByRole('admin') || getTokenByRole('employee')}` })
const getScopeId = () => (getUserByRole('employee') || getUserByRole('admin'))?.id || 'anon'

// In-memory store for large customer lists so we never hit localStorage 5MB quota
const memRequestsCache = new Map()

// Employee: submit customer request
export function useAddCustomer() {
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState('')
  const [success, setSuccess] = useState('')

  const submitCustomer = async (form) => {
    setLoading(true); setError(''); setSuccess('')
    try {
      const r = await api('/customers/request', {
        method: 'POST',
        headers: empHeaders(),
        body: JSON.stringify(form),
      })
      setSuccess(r.message)
      return true
    } catch (e) { setError(e.message); return false }
    finally { setLoading(false) }
  }

  return { submitCustomer, loading, error, success }
}

// Employee: view their submitted customers (SWR cached per user)
export function useMyCustomers() {
  const CACHE_KEY = `my_customers_${getScopeId()}`
  const [customers, setCustomers] = useState(() => cacheGet(CACHE_KEY) || [])
  const [loading, setLoading]     = useState(!cacheGet(CACHE_KEY))
  const [error, setError]         = useState('')

  const refetch = useCallback((force = false) => {
    const cached = cacheGet(CACHE_KEY)
    if (!force && cached) {
      setCustomers(cached)
      setLoading(false)
      api('/customers/my', { headers: empHeaders() })
        .then(d => { cacheSet(CACHE_KEY, d, TTL.list); setCustomers(d) })
        .catch(() => {})
      return
    }
    if (!cached) setLoading(true)
    api('/customers/my', { headers: empHeaders() })
      .then(d => { cacheSet(CACHE_KEY, d, TTL.list); setCustomers(d); setLoading(false) })
      .catch(e => { setError(e.message); setLoading(false) })
  }, [CACHE_KEY])

  useEffect(() => { refetch() }, [refetch])

  return { customers, loading, error, refetch }
}

// Admin: pending requests (independent non-blocking fetches + safe memory cache)
export function useCustomerRequests() {
  const PENDING_KEY = `customer_pending_${getScopeId()}`
  const ALL_KEY = `customer_all_${getScopeId()}`
  const LEGACY_KEY = `customer_requests_${getScopeId()}`

  const initialMem = memRequestsCache.get(ALL_KEY)
  const initialPending = cacheGet(PENDING_KEY) || []
  const initialAll = initialMem?.data || []

  const [pending, setPending]               = useState(initialPending)
  const [all, setAll]                       = useState(initialAll)
  const [pendingLoading, setPendingLoading] = useState(!cacheGet(PENDING_KEY))
  const [allLoading, setAllLoading]         = useState(!initialMem)
  const [reviewingId, setReviewingId]       = useState(null)
  const [error, setError]                   = useState('')
  const [msg, setMsg]                       = useState('')
  const inFlightReviewRef                   = useRef(new Set())

  const refetch = useCallback((force = false) => {
    cacheClear(LEGACY_KEY)
    const cachedPending = !force ? cacheGet(PENDING_KEY) : null
    const cachedAll = !force ? memRequestsCache.get(ALL_KEY) : null

    if (cachedPending) {
      setPending(cachedPending)
      setPendingLoading(false)
    } else if (!pending.length || force) {
      setPendingLoading(true)
    }

    if (cachedAll && Date.now() < cachedAll.exp) {
      setAll(cachedAll.data)
      setAllLoading(false)
    } else if (!all.length || force) {
      setAllLoading(true)
    }

    api('/customers/pending', { headers: adminHeaders() })
      .then(p => {
        const list = Array.isArray(p) ? p : []
        cacheSet(PENDING_KEY, list, 60 * 1000)
        setPending(list)
        setPendingLoading(false)
      })
      .catch(e => {
        if (!cachedPending) setError(e.message)
        setPendingLoading(false)
      })

    api('/customers/all', { headers: adminHeaders() })
      .then(a => {
        const list = Array.isArray(a) ? a : []
        memRequestsCache.set(ALL_KEY, { data: list, exp: Date.now() + 2 * 60 * 1000 })
        setAll(list)
        setAllLoading(false)
      })
      .catch(e => {
        if (!cachedAll) setError(prev => prev || e.message)
        setAllLoading(false)
      })
  }, [PENDING_KEY, ALL_KEY, LEGACY_KEY])

  useEffect(() => { refetch() }, [refetch])

  const applyLocalReview = (id, status) => {
    setPending(prev => {
      const next = prev.filter(c => c.id !== id)
      cacheSet(PENDING_KEY, next, 60 * 1000)
      return next
    })
    setAll(prev => {
      const next = prev.map(c => (c.id === id ? { ...c, status } : c))
      memRequestsCache.set(ALL_KEY, { data: next, exp: Date.now() + 2 * 60 * 1000 })
      return next
    })
  }

  const reviewCustomer = async (id, action) => {
    if (inFlightReviewRef.current.has(id)) return
    inFlightReviewRef.current.add(id)
    setReviewingId(id)
    setMsg(''); setError('')
    try {
      const r = await api(`/customers/${id}/${action}`, { method: 'PATCH', headers: adminHeaders() })
      setMsg(r.message)
      applyLocalReview(id, action === 'approve' ? 'approved' : 'rejected')
      cacheClear(PENDING_KEY)
      memRequestsCache.delete(ALL_KEY)
      refetch(true)
    } catch (e) {
      setError(e.message)
      if (/already|not found/i.test(e.message || '')) {
        cacheClear(PENDING_KEY)
        memRequestsCache.delete(ALL_KEY)
        refetch(true)
      }
    } finally {
      inFlightReviewRef.current.delete(id)
      setReviewingId(prev => (prev === id ? null : prev))
    }
  }

  const approve = (id) => reviewCustomer(id, 'approve')
  const reject  = (id) => reviewCustomer(id, 'reject')

  const updateCustomer = async (id, customerData) => {
    setMsg(''); setError('')
    try {
      const r = await api(`/customers/${id}/update`, {
        method: 'PATCH',
        headers: adminHeaders(),
        body: JSON.stringify(customerData)
      })
      setMsg(r.message)
      cacheClear(PENDING_KEY)
      memRequestsCache.delete(ALL_KEY)
      refetch(true)
      return r
    } catch (e) {
      throw new Error(e.message)
    }
  }

  return {
    pending,
    all,
    loading: allLoading && all.length === 0,
    pendingLoading: pendingLoading && pending.length === 0,
    allLoading: allLoading && all.length === 0,
    reviewingId,
    error,
    msg,
    approve,
    reject,
    updateCustomer,
    refetch,
  }
}
