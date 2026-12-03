import { useState, useEffect, useCallback } from 'react'
import { api } from '../utils/api'

const KEY = 'customer_auth'

const cache = {
  profile: null, txns: null, coins: null, overview: null,
  profileTs: 0,  txnsTs: 0,  coinsTs: 0,  overviewTs: 0,
  TTL: 3 * 60 * 1000,
}

const resetCache = () => {
  cache.profile = null; cache.txns = null; cache.coins = null; cache.overview = null
  cache.profileTs = 0;  cache.txnsTs = 0;  cache.coinsTs = 0;  cache.overviewTs = 0
}

const isFresh = (ts) => ts > 0 && Date.now() - ts < cache.TTL

export function getCustomerToken() {
  try { return JSON.parse(localStorage.getItem(KEY))?.token || null } catch { return null }
}
export function getCustomerUser() {
  try { return JSON.parse(localStorage.getItem(KEY))?.customer || null } catch { return null }
}

const authHeader = () => ({ Authorization: `Bearer ${getCustomerToken()}` })

// ── Login / Logout ────────────────────────────────────────────
export function useCustomerLogin() {
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState('')

  const login = async ({ pan, phone, otp }) => {
    setLoading(true); setError('')
    try {
      const data = await api('/customer/login', { method: 'POST', body: JSON.stringify({ pan, phone, otp }) })
      if (data.step === 2) {
        return data
      }
      localStorage.setItem(KEY, JSON.stringify({ ...data, timestamp: new Date().toISOString() }))
      resetCache()
      return data
    } catch (e) { setError(e.message); return null }
    finally { setLoading(false) }
  }

  const logout = async () => {
    try { await api('/customer/logout', { method: 'POST', headers: authHeader() }) } catch {}
    localStorage.clear()
    resetCache()
  }

  return { login, logout, loading, error, setError }
}

// ── Profile (SWR cached) ──────────────────────────────────────
export function useCustomerProfile() {
  const [profile, setProfile] = useState(cache.profile)
  const [loading, setLoading] = useState(!cache.profile)
  const [error, setError]     = useState('')

  useEffect(() => {
    if (cache.profile && isFresh(cache.profileTs)) {
      setProfile(cache.profile)
      setLoading(false)
      return
    }
    if (!cache.profile) setLoading(true)
    api('/customer/profile', { headers: authHeader() })
      .then(d => { cache.profile = d; cache.profileTs = Date.now(); setProfile(d); setLoading(false) })
      .catch(e => { setError(e.message); setLoading(false) })
  }, [])

  return { profile, loading, error }
}

// ── Coins (SWR cached) ────────────────────────────────────────
export function useCustomerCoins() {
  const [coins, setCoins]         = useState(cache.coins)
  const [loading, setLoading]     = useState(!cache.coins)
  const [redeeming, setRedeeming] = useState(false)
  const [msg, setMsg]             = useState('')
  const [error, setError]         = useState('')

  const refetch = useCallback((force = false) => {
    if (!force && cache.coins && isFresh(cache.coinsTs)) {
      setCoins(cache.coins)
      setLoading(false)
      return
    }
    if (!cache.coins) setLoading(true)
    api('/customer/coins', { headers: authHeader() })
      .then(d => { cache.coins = d; cache.coinsTs = Date.now(); setCoins(d); setLoading(false) })
      .catch(e => { setError(e.message); setLoading(false) })
  }, [])

  useEffect(() => { refetch() }, [refetch])

  const redeem = async (amount) => {
    setRedeeming(true); setMsg(''); setError('')
    try {
      const r = await api('/customer/coins/redeem', { method: 'POST', headers: authHeader(), body: JSON.stringify({ amount }) })
      setMsg(r.message)
      setCoins(prev => {
        const updated = { ...prev, coins: r.remaining, coins_redeemed: (prev?.coins_redeemed || 0) + r.coinsUsed }
        cache.coins = updated
        cache.coinsTs = Date.now()
        return updated
      })
    } catch (e) { setError(e.message) }
    setRedeeming(false)
  }

  return { coins, loading, redeeming, msg, error, redeem, refetch: () => refetch(true), setMsg, setError }
}

// ── Redeem Request (sends to superadmin for approval) ─────────
export function useRedeemRequest() {
  const [loading, setLoading]       = useState(false)
  const [hasPending, setHasPending] = useState(false)
  const [history, setHistory]       = useState([])
  const [msg, setMsg]               = useState('')
  const [error, setError]           = useState('')

  const fetchStatus = useCallback(() => {
    api('/customer/coins/redeem-status',  { headers: authHeader() }).then(d => setHasPending(d.hasPending)).catch(() => {})
    api('/customer/coins/redeem-history', { headers: authHeader() }).then(d => setHistory(Array.isArray(d) ? d : [])).catch(() => {})
  }, [])

  useEffect(() => { fetchStatus() }, [fetchStatus])

  const submitRequest = async (coins) => {
    setLoading(true); setMsg(''); setError('')
    try {
      const r = await api('/customer/coins/redeem-request', {
        method: 'POST',
        headers: authHeader(),
        body: JSON.stringify({ coins }),
      })
      setMsg(r.message || 'Request submitted! Awaiting superadmin approval.')
      setHasPending(true)
      fetchStatus()
      return true
    } catch (e) { setError(e.message); return false }
    finally { setLoading(false) }
  }

  return { submitRequest, hasPending, history, loading, msg, error, setMsg, setError }
}

// ── Transactions (SWR cached) ─────────────────────────────────
export function useCustomerTransactions() {
  const [txns, setTxns]       = useState(cache.txns || [])
  const [loading, setLoading] = useState(!cache.txns)
  const [error, setError]     = useState('')

  const refetch = useCallback((force = false) => {
    if (!force && cache.txns && isFresh(cache.txnsTs)) { setTxns(cache.txns); setLoading(false); return }
    if (!cache.txns) setLoading(true)
    api('/customer/transactions', { headers: authHeader() })
      .then(d => { cache.txns = d; cache.txnsTs = Date.now(); setTxns(d); setLoading(false) })
      .catch(e => { setError(e.message); setLoading(false) })
  }, [])

  useEffect(() => { refetch() }, [refetch])

  return { txns, loading, error, refetch: () => refetch(true) }
}

// ── Customer Dashboard Overview (pending, cards, due dates) ───
export function useCustomerOverview() {
  const [data, setData]       = useState(cache.overview)
  const [loading, setLoading] = useState(!cache.overview)
  const [error, setError]     = useState('')

  const refetch = useCallback((force = false) => {
    if (!force && cache.overview && isFresh(cache.overviewTs)) {
      setData(cache.overview)
      setLoading(false)
      return
    }
    if (!cache.overview) setLoading(true)
    api('/customer/overview', { headers: authHeader() })
      .then(d => { cache.overview = d; cache.overviewTs = Date.now(); setData(d); setLoading(false) })
      .catch(e => { setError(e.message); setLoading(false) })
  }, [])

  useEffect(() => { refetch() }, [refetch])

  return { overview: data, loading, error, refetch: () => refetch(true) }
}
