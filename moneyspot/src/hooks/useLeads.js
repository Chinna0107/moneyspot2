import { useState, useEffect, useCallback } from 'react'
import { api } from '../utils/api'
import { getCurrentToken, getTokenByRole, getUserByRole } from '../utils/tokenUtils'
import { cacheGet, cacheSet, TTL } from '../utils/cache'

const auth = () => ({ Authorization: `Bearer ${getCurrentToken()}` })

// ── useLeads (SWR cached) ─────────────────────────────────────
export function useLeads(filterStatus = '', filterType = '') {
  const userId = (getUserByRole('employee') || getUserByRole('admin') || getUserByRole('superadmin'))?.id || 'anon'
  const cacheKey = `leads_${userId}_${filterStatus}_${filterType}`
  const initial = cacheGet(cacheKey)

  const [leads, setLeads]     = useState(initial?.leads ?? [])
  const [stats, setStats]     = useState(initial?.stats ?? {})
  const [loading, setLoading] = useState(!initial)
  const [error, setError]     = useState('')

  const load = useCallback((force = false) => {
    const cached = cacheGet(cacheKey)
    if (!force && cached) {
      setLeads(cached.leads); setStats(cached.stats); setLoading(false)
    } else if (!cached) {
      setLoading(true)
    }
    const p = new URLSearchParams()
    if (filterStatus) p.set('status', filterStatus)
    if (filterType)   p.set('lead_type', filterType)
    Promise.all([
      api(`/leads?${p}`, { headers: auth() }),
      api('/leads/stats', { headers: auth() }),
    ]).then(([l, s]) => {
      cacheSet(cacheKey, { leads: l, stats: s }, TTL.dashboard)
      setLeads(l); setStats(s); setLoading(false); setError('')
    }).catch(e => { setError(e.message); setLoading(false) })
  }, [cacheKey, filterStatus, filterType])

  useEffect(() => { load() }, [load])

  const createLead = async (form) => {
    try {
      const r = await api('/leads', { method: 'POST', headers: auth(), body: JSON.stringify(form) })
      load()
      return r
    } catch (e) { throw e }
  }

  const updateStatus = async (id, status) => {
    try {
      await api(`/leads/${id}`, { method: 'PATCH', headers: auth(), body: JSON.stringify({ status }) })
      setLeads(l => l.map(x => x.id === id ? { ...x, status } : x))
    } catch (e) { throw e }
  }

  return { leads, stats, loading, error, load, createLead, updateStatus }
}

// ── useSuperAdminCustomers ────────────────────────────────────
export function useSuperAdminCustomers(branch = '', status = '', search = '') {
  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState('')

  const authSA = () => ({ Authorization: `Bearer ${getTokenByRole('superadmin')}` })

  const load = useCallback(() => {
    setLoading(true)
    const p = new URLSearchParams()
    if (branch) p.set('branch', branch)
    if (status) p.set('status', status)
    if (search) p.set('search', search)
    api(`/customers/superadmin/all?${p}`, { headers: authSA() })
      .then(d => { setData(d); setLoading(false); setError('') })
      .catch(e => { setError(e.message); setLoading(false) })
  }, [branch, status, search])

  useEffect(() => { load() }, [load])

  return {
    customers:   data?.customers   ?? [],
    stats:       data?.stats       ?? {},
    branchStats: data?.branchStats ?? [],
    loading,
    error,
    load,
  }
}
