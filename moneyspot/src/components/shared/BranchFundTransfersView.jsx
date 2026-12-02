import React, { useState, useEffect } from 'react'
import * as XLSX from 'xlsx'
import { api } from '../../utils/api'
import { getTokenByRole } from '../../utils/tokenUtils'
import './BranchFundTransfers.css'

const fmt = n => Number(parseFloat(n) || 0).toLocaleString('en-IN')
const fmtDate = d => {
  if (!d) return '-'
  try {
    return new Date(d).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    })
  } catch (_) { return d }
}

export default function BranchFundTransfersView({ role = 'admin', branchName = null }) {
  const token = getTokenByRole(role === 'superadmin' ? 'superadmin' : (role === 'employee' ? 'employee' : 'admin'))
  const authHeaders = { Authorization: `Bearer ${token}` }

  // Data states
  const [transfers, setTransfers] = useState([])
  const [stats, setStats] = useState({})
  const [branches, setBranches] = useState([])
  const [wallets, setWallets] = useState([])
  const [activeBranch, setActiveBranch] = useState(branchName || '')
  const [matrix, setMatrix] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  // Filter states
  const [viewTab, setViewTab] = useState(role === 'superadmin' ? 'all' : 'incoming') // 'incoming', 'outgoing', 'all', 'matrix'
  const [statusFilter, setStatusFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedBranchFilter, setSelectedBranchFilter] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  // Modal states
  const [showRequestModal, setShowRequestModal] = useState(false)
  const [actionModal, setActionModal] = useState(null) // { type: 'dispatch' | 'receive' | 'reject', transfer: obj }

  // Form states for Request Modal
  const [reqTargetBranch, setReqTargetBranch] = useState('')
  const [reqFromBranch, setReqFromBranch] = useState('')
  const [reqAmount, setReqAmount] = useState('')
  const [reqPurpose, setReqPurpose] = useState('')
  const [reqUrgency, setReqUrgency] = useState('Normal')
  const [reqCustomer, setReqCustomer] = useState(null)
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerOptions, setCustomerOptions] = useState([])
  const [searchingCust, setSearchingCust] = useState(false)

  // Form states for Action Modals
  const [actionWalletId, setActionWalletId] = useState('')
  const [actionTransferMode, setActionTransferMode] = useState('Internal Wallet')
  const [actionRef, setActionRef] = useState('')
  const [actionRemarks, setActionRemarks] = useState('')
  const [actionReason, setActionReason] = useState('')
  const [actionLoading, setActionLoading] = useState(false)

  // Fetch branches & user wallets
  useEffect(() => {
    fetchBranches()
    fetchWallets()
  }, [role, activeBranch])

  // Fetch transfers on filter change
  useEffect(() => {
    fetchTransfers()
    if (role === 'superadmin' && viewTab === 'matrix') {
      fetchMatrix()
    }
  }, [viewTab, statusFilter, selectedBranchFilter, activeBranch, fromDate, toDate])

  // Debounced customer search
  useEffect(() => {
    if (!customerSearch || customerSearch.trim().length < 2) {
      setCustomerOptions([])
      return
    }
    const timer = setTimeout(async () => {
      setSearchingCust(true)
      try {
        const res = await api(`/finance/branch-transfers/customers/search?q=${encodeURIComponent(customerSearch.trim())}`, {
          headers: authHeaders
        })
        setCustomerOptions(res?.customers || [])
      } catch (err) {
        console.error(err)
      } finally {
        setSearchingCust(false)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [customerSearch])

  const fetchBranches = async () => {
    try {
      const res = await api('/finance/branch-transfers/branches', { headers: authHeaders })
      setBranches(res?.branches || [])
    } catch (_) {}
  }

  const fetchWallets = async () => {
    try {
      const res = await api('/finance/branch-transfers/wallets', { headers: authHeaders })
      setWallets(res?.wallets || [])
    } catch (_) {}
  }

  const fetchMatrix = async () => {
    try {
      const res = await api('/finance/branch-transfers/summary-matrix', { headers: authHeaders })
      setMatrix(res?.matrix || [])
    } catch (_) {}
  }

  const fetchTransfers = async () => {
    setLoading(true)
    setError('')
    try {
      let q = `?view=${viewTab}&status=${statusFilter}`
      if (searchQuery.trim()) q += `&search=${encodeURIComponent(searchQuery.trim())}`
      if (selectedBranchFilter) q += `&branch=${encodeURIComponent(selectedBranchFilter)}`
      if (fromDate) q += `&from_date=${encodeURIComponent(fromDate)}`
      if (toDate) q += `&to_date=${encodeURIComponent(toDate)}`
      
      const res = await api(`/finance/branch-transfers${q}`, { headers: authHeaders })
      setTransfers(res?.transfers || [])
      setStats(res?.stats || {})
      if (res?.activeBranch) {
        setActiveBranch(res.activeBranch)
      }
    } catch (err) {
      setError(err.message || 'Failed to fetch branch transfers')
    } finally {
      setLoading(false)
    }
  }

  // ── Export to Excel ──────────────────────────────────────────
  const handleExportExcel = () => {
    if (!transfers.length) {
      alert('No transfers available to export.')
      return
    }

    const rows = transfers.map((t, idx) => ({
      'S.No': idx + 1,
      'Request No': t.request_no,
      'Date': fmtDate(t.created_at),
      'Requesting Branch (Receiver)': t.requesting_branch,
      'Target Branch (Sender)': t.target_branch,
      'Amount (₹)': parseFloat(t.amount) || 0,
      'Status': t.status,
      'Urgency': t.urgency || 'Normal',
      'Customer Name': t.customer_name || 'N/A',
      'Customer Phone': t.customer_phone || 'N/A',
      'Purpose': t.purpose || '',
      'Transfer Mode': t.transfer_mode || '',
      'UTR / Ref No': t.transaction_ref || '',
      'Debit Wallet (Out)': t.from_wallet_name || '',
      'Credit Wallet (In)': t.to_wallet_name || '',
      'Requested By': t.requested_by_name || '',
      'Dispatched By': t.dispatched_by_name || '',
      'Dispatched Date': fmtDate(t.dispatched_at),
      'Received By': t.received_by_name || '',
      'Received Date': fmtDate(t.received_at),
      'Rejection Reason': t.rejection_reason || '',
      'Remarks': t.remarks || ''
    }))

    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Fund Transfers')
    XLSX.writeFile(wb, `inter_branch_transfers_${new Date().toISOString().split('T')[0]}.xlsx`)
  }

  // ── Export to PDF ────────────────────────────────────────────
  const handleExportPDF = () => {
    if (!transfers.length) {
      alert('No transfers available to export.')
      return
    }

    const dateStr = new Date().toLocaleString('en-IN')
    const rowsHtml = transfers.map((t, idx) => `
      <tr>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-size: 11px;">${idx + 1}</td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-size: 11px; font-weight: bold;">
          ${t.request_no}<br/>
          <span style="color:#64748b; font-weight:normal; font-size:10px">${fmtDate(t.created_at)}</span>
        </td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-size: 11px;">
          From: <b>${t.target_branch}</b><br/>
          To: <b>${t.requesting_branch}</b>
        </td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-size: 12px; font-weight: bold; color: #0f172a;">
          ₹${fmt(t.amount)}
        </td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-size: 11px;">
          ${t.customer_name ? `<b>${t.customer_name}</b><br/><span style="color:#64748b; font-size:10px">${t.customer_phone || ''}</span>` : '—'}
        </td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-size: 11px;">
          ${t.purpose || '—'}
        </td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-size: 11px;">
          <b>${t.status.toUpperCase()}</b>
        </td>
        <td style="padding: 6px; border: 1px solid #cbd5e1; font-size: 10px;">
          Out: ${t.from_wallet_name || '—'}<br/>
          In: ${t.to_wallet_name || '—'}
        </td>
      </tr>
    `).join('')

    const printWindow = window.open('', '_blank')
    if (!printWindow) {
      alert('Please allow popups to export PDF.')
      return
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Inter-Branch Fund Transfers Report</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; padding: 24px; color: #1e293b; }
            h1 { font-size: 18px; margin: 0 0 6px 0; color: #1e1b4b; }
            .meta { font-size: 12px; color: #64748b; margin-bottom: 16px; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th { background: #f1f5f9; padding: 8px 6px; border: 1px solid #cbd5e1; font-size: 11px; text-align: left; }
            @media print {
              @page { size: landscape; margin: 12mm; }
              body { padding: 0; }
            }
          </style>
        </head>
        <body>
          <h1>🔄 MoneySpot — Inter-Branch Fund Transfers Statement</h1>
          <div class="meta">
            Generated on: <b>${dateStr}</b> | Branch Context: <b>${activeBranch || 'All Branches'}</b> | Total Records: <b>${transfers.length}</b>
            ${fromDate ? ` | From: <b>${fromDate}</b>` : ''} ${toDate ? ` | To: <b>${toDate}</b>` : ''}
          </div>
          <table>
            <thead>
              <tr>
                <th style="width: 30px;">#</th>
                <th>Request # & Date</th>
                <th>Route (Sender → Receiver)</th>
                <th>Amount</th>
                <th>Customer Linked</th>
                <th>Purpose</th>
                <th>Status</th>
                <th>Wallets (Out / In)</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
          <script>
            window.onload = function() {
              window.print();
            }
          </script>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  // Handle Create Request
  const handleCreateRequest = async (e) => {
    e.preventDefault()
    setError('')
    setSuccessMsg('')
    if (!reqTargetBranch) {
      setError('Please choose target branch.')
      return
    }
    if (!reqAmount || parseFloat(reqAmount) <= 0) {
      setError('Please enter a valid amount.')
      return
    }

    try {
      setActionLoading(true)
      const payload = {
        target_branch: reqTargetBranch,
        amount: parseFloat(reqAmount),
        purpose: reqPurpose,
        urgency: reqUrgency,
        customer_id: reqCustomer?.id || null,
        customer_name: reqCustomer?.name || null,
        customer_phone: reqCustomer?.phone || null,
        requesting_branch: role === 'superadmin' ? reqFromBranch : undefined
      }

      await api('/finance/branch-transfers/request', {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })

      setSuccessMsg('Fund request raised successfully!')
      setShowRequestModal(false)
      resetRequestForm()
      fetchTransfers()
    } catch (err) {
      setError(err.message || 'Failed to submit request')
    } finally {
      setActionLoading(false)
    }
  }

  const resetRequestForm = () => {
    setReqTargetBranch('')
    setReqFromBranch('')
    setReqAmount('')
    setReqPurpose('')
    setReqUrgency('Normal')
    setReqCustomer(null)
    setCustomerSearch('')
  }

  // Handle Dispatch / Receive / Reject
  const handleActionSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccessMsg('')
    setActionLoading(true)

    const { type, transfer } = actionModal
    try {
      if (type === 'dispatch') {
        if (!actionWalletId) {
          setError('Please select wallet to debit funds from.')
          setActionLoading(false)
          return
        }
        await api(`/finance/branch-transfers/${transfer.id}/dispatch`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from_wallet_id: actionWalletId,
            transfer_mode: actionTransferMode,
            transaction_ref: actionRef,
            remarks: actionRemarks
          })
        })
        setSuccessMsg(`Transfer dispatched to ${transfer.requesting_branch}! Ledger updated.`)
      } else if (type === 'receive') {
        if (!actionWalletId) {
          setError('Please select wallet to credit funds into.')
          setActionLoading(false)
          return
        }
        await api(`/finance/branch-transfers/${transfer.id}/receive`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to_wallet_id: actionWalletId,
            remarks: actionRemarks
          })
        })
        setSuccessMsg(`Funds received and credited to your wallet! Transfer completed.`)
      } else if (type === 'reject') {
        await api(`/finance/branch-transfers/${transfer.id}/reject`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rejection_reason: actionReason
          })
        })
        setSuccessMsg('Transfer request rejected.')
      }

      setActionModal(null)
      resetActionForm()
      fetchTransfers()
      fetchWallets()
    } catch (err) {
      setError(err.message || 'Action failed')
    } finally {
      setActionLoading(false)
    }
  }

  const resetActionForm = () => {
    setActionWalletId('')
    setActionTransferMode('Internal Wallet')
    setActionRef('')
    setActionRemarks('')
    setActionReason('')
  }

  // Filter available wallets for dispatch (belongs to target branch) or receive (belongs to requesting branch)
  const getEligibleWallets = () => {
    if (!actionModal) return []
    const isDispatch = actionModal.type === 'dispatch'
    const targetBranch = isDispatch ? actionModal.transfer.target_branch : actionModal.transfer.requesting_branch
    return wallets.filter(w => !w.branch || w.branch.toLowerCase() === targetBranch.toLowerCase())
  }

  return (
    <div className="bft-wrapper">
      {/* Header */}
      <div className="bft-header">
        <div className="bft-title-area">
          <div className="bft-icon-box">🔄</div>
          <div>
            <h1 className="bft-title">
              Inter-Branch Fund Transfers
              {activeBranch && (
                <span className="bft-branch-tag">
                  📍 {activeBranch}
                </span>
              )}
            </h1>
            <p className="bft-subtitle">
              Request funds across branches with customer linking, track real-time dispatches, and auto-sync dual ledgers.
            </p>
          </div>
        </div>

        <div>
          <button
            onClick={() => setShowRequestModal(true)}
            className="bft-btn-primary"
          >
            ➕ Ask For Funds (New Request)
          </button>
        </div>
      </div>

      {/* Messages */}
      {successMsg && (
        <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', padding: '12px 18px', borderRadius: 12, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 2px 8px rgba(6, 95, 70, 0.08)' }}>
          <span style={{ fontWeight: 600 }}>✅ {successMsg}</span>
          <button onClick={() => setSuccessMsg('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#065f46', fontSize: 16 }}>✕</button>
        </div>
      )}
      {error && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '12px 18px', borderRadius: 12, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 2px 8px rgba(153, 27, 27, 0.08)' }}>
          <span style={{ fontWeight: 600 }}>⚠️ {error}</span>
          <button onClick={() => setError('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#991b1b', fontSize: 16 }}>✕</button>
        </div>
      )}

      {/* Stat Cards */}
      <div className="bft-stats-grid">
        <div className="bft-card bft-card-pending">
          <div className="bft-card-label" style={{ color: '#b45309' }}>⏳ Pending Requests</div>
          <div className="bft-card-value">{stats.pending_count || 0}</div>
          <div className="bft-card-sub">Awaiting dispatch by sender</div>
        </div>

        <div className="bft-card bft-card-transit">
          <div className="bft-card-label" style={{ color: '#2563eb' }}>🚀 In Transit</div>
          <div className="bft-card-value">{stats.in_transit_count || 0}</div>
          <div className="bft-card-sub">Dispatched, awaiting receipt</div>
        </div>

        <div className="bft-card bft-card-completed">
          <div className="bft-card-label" style={{ color: '#059669' }}>✅ Settled & Credited</div>
          <div className="bft-card-value">{stats.completed_count || 0}</div>
          <div className="bft-card-sub" style={{ color: '#059669', fontWeight: 700 }}>₹{fmt(stats.completed_volume || 0)} settled</div>
        </div>

        {activeBranch && (
          <>
            <div className="bft-card bft-card-in">
              <div className="bft-card-label" style={{ color: '#047857' }}>📥 Funds In (Received)</div>
              <div className="bft-card-value" style={{ color: '#047857' }}>₹{fmt(stats.total_received_in || 0)}</div>
              <div className="bft-card-sub">Credited into local wallets</div>
            </div>

            <div className="bft-card bft-card-out">
              <div className="bft-card-label" style={{ color: '#be123c' }}>📤 Funds Out (Sent)</div>
              <div className="bft-card-value" style={{ color: '#be123c' }}>₹{fmt(stats.total_sent_out || 0)}</div>
              <div className="bft-card-sub">Debited from local wallets</div>
            </div>
          </>
        )}
      </div>

      {/* View Tabs & Filter Bar */}
      <div className="bft-filter-bar">
        <div className="bft-tabs-row">
          <div className="bft-tabs-group">
            {role !== 'superadmin' ? (
              <>
                <button
                  onClick={() => setViewTab('incoming')}
                  className={`bft-tab-btn ${viewTab === 'incoming' ? 'active' : ''}`}
                >
                  📥 Requests for Our Money ({stats.pending_count || 0})
                </button>
                <button
                  onClick={() => setViewTab('outgoing')}
                  className={`bft-tab-btn ${viewTab === 'outgoing' ? 'active' : ''}`}
                >
                  📤 Our Requests to Others
                </button>
                <button
                  onClick={() => setViewTab('all')}
                  className={`bft-tab-btn ${viewTab === 'all' ? 'active' : ''}`}
                >
                  📜 All Branch In/Out
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setViewTab('all')}
                  className={`bft-tab-btn ${viewTab === 'all' ? 'active' : ''}`}
                >
                  📋 All Branch Transfers
                </button>
                <button
                  onClick={() => setViewTab('matrix')}
                  className={`bft-tab-btn ${viewTab === 'matrix' ? 'active' : ''}`}
                >
                  📊 Cross-Branch Matrix & Balances
                </button>
              </>
            )}
          </div>
        </div>

        {viewTab !== 'matrix' && (
          <div className="bft-filters-row">
            <input
              type="text"
              placeholder="🔍 Search Req#, Customer, Phone, Reason..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchTransfers()}
              className="bft-input-search"
            />

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bft-select"
            >
              <option value="all">All Statuses</option>
              <option value="pending">⏳ Pending</option>
              <option value="approved">🚀 In Transit</option>
              <option value="completed">✅ Completed</option>
              <option value="rejected">❌ Rejected</option>
              <option value="cancelled">🚫 Cancelled</option>
            </select>

            {role === 'superadmin' && (
              <select
                value={selectedBranchFilter}
                onChange={(e) => setSelectedBranchFilter(e.target.value)}
                className="bft-select"
              >
                <option value="">All Branches</option>
                {branches.map(b => (
                  <option key={b.id} value={b.name}>{b.name}</option>
                ))}
              </select>
            )}

            {/* Date-wise filter */}
            <div className="bft-date-field">
              <span>From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="bft-input-date"
              />
            </div>
            <div className="bft-date-field">
              <span>To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="bft-input-date"
              />
            </div>
            {(fromDate || toDate) && (
              <button
                onClick={() => { setFromDate(''); setToDate('') }}
                style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #fecaca', background: '#fee2e2', color: '#b91c1c', cursor: 'pointer', fontWeight: 700, fontSize: 11 }}
                title="Clear date filter"
              >
                ✕ Reset Date
              </button>
            )}

            <button
              onClick={fetchTransfers}
              className="bft-btn-search"
            >
              Filter
            </button>

            {/* Export Buttons */}
            <div className="bft-export-group">
              <button
                onClick={handleExportExcel}
                className="bft-btn-excel"
                title="Export current view to Excel (.xlsx)"
              >
                📊 Excel
              </button>
              <button
                onClick={handleExportPDF}
                className="bft-btn-pdf"
                title="Print or Save as PDF"
              >
                📄 PDF
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Content: Matrix View or Table View */}
      {viewTab === 'matrix' ? (
        <div className="bft-table-card" style={{ padding: 24 }}>
          <h3 style={{ margin: '0 0 16px', color: '#1e293b', fontSize: 16, fontWeight: 800 }}>
            📊 Cross-Branch Flow Matrix & Open Balances
          </h3>
          <table className="bft-table">
            <thead>
              <tr>
                <th>Requesting Branch (Receiver)</th>
                <th>Target Branch (Sender)</th>
                <th>Total Transfers</th>
                <th>Settled Volume</th>
                <th>Pending Volume</th>
                <th>In Transit Volume</th>
              </tr>
            </thead>
            <tbody>
              {matrix.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>
                    No cross-branch fund transfer records found yet.
                  </td>
                </tr>
              ) : (
                matrix.map((row, idx) => (
                  <tr key={idx}>
                    <td style={{ fontWeight: 700, color: '#1e293b' }}>📥 {row.requesting_branch}</td>
                    <td style={{ fontWeight: 700, color: '#475569' }}>📤 {row.target_branch}</td>
                    <td>{row.transfer_count}</td>
                    <td style={{ fontWeight: 800, color: '#16a34a' }}>₹{fmt(row.settled_amount)}</td>
                    <td style={{ color: '#d97706', fontWeight: 700 }}>₹{fmt(row.pending_amount)}</td>
                    <td style={{ color: '#2563eb', fontWeight: 700 }}>₹{fmt(row.in_transit_amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bft-table-card">
          <div style={{ overflowX: 'auto' }}>
            <table className="bft-table">
              <thead>
                <tr>
                  <th>Request # & Date</th>
                  <th>Route (From → To)</th>
                  <th>Amount</th>
                  <th>Customer Linked</th>
                  <th>Purpose / Reason</th>
                  <th>Status</th>
                  <th>Wallets & Mode</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} style={{ padding: 48, textAlign: 'center', color: '#94a3b8' }}>
                      ⏳ Loading fund transfers...
                    </td>
                  </tr>
                ) : transfers.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: 48, textAlign: 'center', color: '#94a3b8' }}>
                      No transfers found matching your filters.
                    </td>
                  </tr>
                ) : (
                  transfers.map(t => {
                    const isOutgoingForMe = activeBranch && t.requesting_branch.toLowerCase() === activeBranch.toLowerCase()
                    const isIncomingForMe = activeBranch && t.target_branch.toLowerCase() === activeBranch.toLowerCase()
                    const isSuper = role === 'superadmin'

                    return (
                      <tr key={t.id}>
                        {/* Request No & Date */}
                        <td>
                          <div style={{ fontWeight: 800, color: '#402070', fontSize: 14 }}>{t.request_no}</div>
                          <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{fmtDate(t.created_at)}</div>
                          <div style={{ fontSize: 11, color: '#94a3b8' }}>By: {t.requested_by_name || 'Staff'}</div>
                          {t.urgency === 'Immediate' && (
                            <span className="bft-badge-urgent">
                              🚨 Urgent
                            </span>
                          )}
                        </td>

                        {/* Route */}
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                              <span style={{ color: '#64748b', fontSize: 11 }}>Sender:</span>
                              <span style={{ fontWeight: 700, color: isIncomingForMe ? '#b91c1c' : '#334155' }}>
                                📤 {t.target_branch}
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                              <span style={{ color: '#64748b', fontSize: 11 }}>Receiver:</span>
                              <span style={{ fontWeight: 700, color: isOutgoingForMe ? '#15803d' : '#334155' }}>
                                📥 {t.requesting_branch}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Amount */}
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span style={{ fontSize: 16, fontWeight: 900, color: '#0f172a' }}>
                            ₹{fmt(t.amount)}
                          </span>
                        </td>

                        {/* Customer Link */}
                        <td>
                          {t.customer_name ? (
                            <div>
                              <div style={{ fontWeight: 700, color: '#1e293b' }}>👤 {t.customer_name}</div>
                              {t.customer_phone && <div style={{ fontSize: 11, color: '#64748b' }}>📞 {t.customer_phone}</div>}
                              {t.customer_id && <div style={{ fontSize: 10, color: '#94a3b8' }}>ID #{t.customer_id}</div>}
                            </div>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: 12 }}>— General Cash —</span>
                          )}
                        </td>

                        {/* Purpose */}
                        <td style={{ maxWidth: 220 }}>
                          <div style={{ fontSize: 12, color: '#334155', lineHeight: 1.4 }}>
                            {t.purpose || 'No description provided'}
                          </div>
                          {t.rejection_reason && (
                            <div style={{ marginTop: 4, background: '#fef2f2', color: '#991b1b', fontSize: 11, padding: '2px 6px', borderRadius: 4 }}>
                              Reason: {t.rejection_reason}
                            </div>
                          )}
                        </td>

                        {/* Status */}
                        <td>
                          {t.status === 'pending' && (
                            <span className="bft-badge bft-badge-pending">
                              ⏳ Pending Dispatch
                            </span>
                          )}
                          {t.status === 'approved' && (
                            <span className="bft-badge bft-badge-approved">
                              🚀 In Transit
                            </span>
                          )}
                          {t.status === 'completed' && (
                            <span className="bft-badge bft-badge-completed">
                              ✅ Settled & Credited
                            </span>
                          )}
                          {t.status === 'rejected' && (
                            <span className="bft-badge bft-badge-rejected">
                              ❌ Rejected
                            </span>
                          )}
                          {t.status === 'cancelled' && (
                            <span className="bft-badge" style={{ background: '#f1f5f9', color: '#64748b' }}>
                              🚫 Cancelled
                            </span>
                          )}
                        </td>

                        {/* Wallets & Mode */}
                        <td style={{ fontSize: 11 }}>
                          {t.from_wallet_name && (
                            <div style={{ color: '#b91c1c' }}>
                              Out: <b>{t.from_wallet_name}</b>
                            </div>
                          )}
                          {t.to_wallet_name && (
                            <div style={{ color: '#15803d' }}>
                              In: <b>{t.to_wallet_name}</b>
                            </div>
                          )}
                          {t.transfer_mode && (
                            <div style={{ color: '#64748b', marginTop: 2 }}>
                              Mode: {t.transfer_mode}
                              {t.transaction_ref && ` (${t.transaction_ref})`}
                            </div>
                          )}
                        </td>

                        {/* Actions */}
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                            {/* Action 1: Dispatch (Target Branch or Super Admin) */}
                            {t.status === 'pending' && (isIncomingForMe || isSuper) && (
                              <>
                                <button
                                  onClick={() => {
                                    setActionModal({ type: 'dispatch', transfer: t })
                                    setActionWalletId('')
                                    setActionTransferMode('Internal Wallet')
                                    setActionRef('')
                                    setActionRemarks('')
                                  }}
                                  className="bft-action-send"
                                >
                                  💸 Send Funds
                                </button>
                                <button
                                  onClick={() => {
                                    setActionModal({ type: 'reject', transfer: t })
                                    setActionReason('')
                                  }}
                                  className="bft-action-reject"
                                >
                                  ✕ Reject
                                </button>
                              </>
                            )}

                            {/* Action 2: Confirm Receipt (Requesting Branch or Super Admin) */}
                            {t.status === 'approved' && (isOutgoingForMe || isSuper) && (
                              <button
                                onClick={() => {
                                  setActionModal({ type: 'receive', transfer: t })
                                  setActionWalletId('')
                                  setActionRemarks('')
                                }}
                                className="bft-action-receive"
                              >
                                📥 Confirm Receipt
                              </button>
                            )}

                            {/* View info pill if done */}
                            {t.status === 'completed' && (
                              <span style={{ fontSize: 11, color: '#16a34a', fontWeight: 800 }}>
                                Settled
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── MODAL: Request Funds (Ask For Money) ─────────── */}
      {showRequestModal && (
        <div className="bft-modal-overlay">
          <div className="bft-modal-card">
            <div className="bft-modal-header">
              <h3>➕ Ask For Funds (Inter-Branch Request)</h3>
              <button onClick={() => setShowRequestModal(false)} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#64748b' }}>✕</button>
            </div>

            <form onSubmit={handleCreateRequest} className="bft-modal-body">
              {role === 'superadmin' && (
                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                    Requesting Branch (Who Needs Money?)*
                  </label>
                  <select
                    value={reqFromBranch}
                    onChange={(e) => setReqFromBranch(e.target.value)}
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                  >
                    <option value="">Select Requesting Branch</option>
                    {branches.map(b => (
                      <option key={b.id} value={b.name}>{b.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                    Ask From Branch (Target)*
                  </label>
                  <select
                    value={reqTargetBranch}
                    onChange={(e) => setReqTargetBranch(e.target.value)}
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                  >
                    <option value="">Select Target Branch</option>
                    {branches
                      .filter(b => b.name.toLowerCase() !== (role === 'superadmin' ? reqFromBranch : activeBranch).toLowerCase())
                      .map(b => (
                        <option key={b.id} value={b.name}>{b.name}</option>
                      ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                    Amount Needed (₹)*
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="e.g. 50000"
                    value={reqAmount}
                    onChange={(e) => setReqAmount(e.target.value)}
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, fontWeight: 700 }}
                  />
                </div>
              </div>

              {/* Customer Link Autocomplete */}
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                  Link with Customer (Optional, recommended for disbursement/loan)
                </label>
                {reqCustomer ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#f1f5f9', padding: '8px 12px', borderRadius: 8 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13, color: '#1e293b' }}>👤 {reqCustomer.name}</div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>📞 {reqCustomer.phone} | Branch: {reqCustomer.branch || 'N/A'}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReqCustomer(null)}
                      style={{ background: 'none', border: 'none', color: '#ef4444', fontWeight: 700, cursor: 'pointer', fontSize: 12 }}
                    >
                      Remove ✕
                    </button>
                  </div>
                ) : (
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      placeholder="Type Customer Name or Mobile to search..."
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                    />
                    {searchingCust && (
                      <span style={{ position: 'absolute', right: 10, top: 10, fontSize: 11, color: '#94a3b8' }}>Searching...</span>
                    )}
                    {customerOptions.length > 0 && (
                      <div style={{ position: 'absolute', left: 0, right: 0, top: 42, background: '#fff', border: '1px solid #cbd5e1', borderRadius: 8, boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)', zIndex: 10, maxHeight: 180, overflowY: 'auto' }}>
                        {customerOptions.map(c => (
                          <div
                            key={c.id}
                            onClick={() => {
                              setReqCustomer(c)
                              setCustomerOptions([])
                              setCustomerSearch('')
                            }}
                            style={{ padding: '8px 12px', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', fontSize: 12 }}
                            onMouseEnter={(e) => e.currentTarget.style.background = '#f8fafc'}
                            onMouseLeave={(e) => e.currentTarget.style.background = '#fff'}
                          >
                            <div style={{ fontWeight: 700, color: '#1e293b' }}>{c.name}</div>
                            <div style={{ color: '#64748b', fontSize: 11 }}>📞 {c.phone} | Branch: {c.branch || 'None'}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 14, marginBottom: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                    Purpose / Reason*
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Customer gold loan disbursement / Cash shortage"
                    value={reqPurpose}
                    onChange={(e) => setReqPurpose(e.target.value)}
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                    Urgency
                  </label>
                  <select
                    value={reqUrgency}
                    onChange={(e) => setReqUrgency(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                  >
                    <option value="Normal">Normal</option>
                    <option value="Immediate">🚨 Immediate</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 20 }}>
                <button
                  type="button"
                  onClick={() => setShowRequestModal(false)}
                  style={{ padding: '9px 16px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 600 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  style={{
                    padding: '9px 20px', borderRadius: 8, border: 'none',
                    background: '#4f46e5', color: '#fff', fontWeight: 700, cursor: 'pointer'
                  }}
                >
                  {actionLoading ? 'Submitting...' : 'Send Fund Request 🚀'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: Dispatch / Receive / Reject Actions ───── */}
      {actionModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: '#fff', width: '100%', maxWidth: 480, borderRadius: 16, overflow: 'hidden', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
            <div style={{ padding: '18px 24px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
              <h3 style={{ margin: 0, fontSize: 16, color: '#1e1b4b', fontWeight: 800 }}>
                {actionModal.type === 'dispatch' && '💸 Approve & Dispatch Funds'}
                {actionModal.type === 'receive' && '📥 Confirm Receipt & Credit Wallet'}
                {actionModal.type === 'reject' && '❌ Reject Fund Request'}
              </h3>
              <button onClick={() => setActionModal(null)} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#64748b' }}>✕</button>
            </div>

            <form onSubmit={handleActionSubmit} style={{ padding: '20px 24px' }}>
              {/* Summary of what is being approved/received */}
              <div style={{ background: '#f8fafc', padding: '12px 16px', borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>Request No:</span>
                  <span style={{ fontWeight: 700 }}>{actionModal.transfer.request_no}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ color: '#64748b' }}>Amount:</span>
                  <span style={{ fontWeight: 800, color: '#0f172a', fontSize: 15 }}>₹{fmt(actionModal.transfer.amount)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Customer:</span>
                  <span style={{ fontWeight: 600 }}>{actionModal.transfer.customer_name || 'General'}</span>
                </div>
              </div>

              {actionModal.type === 'dispatch' && (
                <>
                  <div style={{ marginBottom: 14 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                      Debit From Wallet ({actionModal.transfer.target_branch})*
                    </label>
                    <select
                      value={actionWalletId}
                      onChange={(e) => setActionWalletId(e.target.value)}
                      required
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                    >
                      <option value="">Select Wallet</option>
                      {getEligibleWallets().map(w => (
                        <option key={w.id} value={w.id}>
                          {w.name} (Bal: ₹{fmt(w.balance)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                        Transfer Mode
                      </label>
                      <select
                        value={actionTransferMode}
                        onChange={(e) => setActionTransferMode(e.target.value)}
                        style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                      >
                        <option value="Internal Wallet">Internal Wallet</option>
                        <option value="Cash">Cash Handover</option>
                        <option value="UPI">UPI</option>
                        <option value="Bank Transfer">Bank Transfer (NEFT/IMPS)</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                        UTR / Receipt Ref
                      </label>
                      <input
                        type="text"
                        placeholder="Ref # (if bank/UPI)"
                        value={actionRef}
                        onChange={(e) => setActionRef(e.target.value)}
                        style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                      />
                    </div>
                  </div>
                </>
              )}

              {actionModal.type === 'receive' && (
                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                    Credit Into Wallet ({actionModal.transfer.requesting_branch})*
                  </label>
                  <select
                    value={actionWalletId}
                    onChange={(e) => setActionWalletId(e.target.value)}
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                  >
                    <option value="">Select Wallet</option>
                    {getEligibleWallets().map(w => (
                      <option key={w.id} value={w.id}>
                        {w.name} (Bal: ₹{fmt(w.balance)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {actionModal.type === 'reject' ? (
                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                    Reason for Rejection*
                  </label>
                  <textarea
                    rows={3}
                    placeholder="e.g. Insufficient branch cash / incorrect customer..."
                    value={actionReason}
                    onChange={(e) => setActionReason(e.target.value)}
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                  />
                </div>
              ) : (
                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                    Remarks (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Optional note"
                    value={actionRemarks}
                    onChange={(e) => setActionRemarks(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 20 }}>
                <button
                  type="button"
                  onClick={() => setActionModal(null)}
                  style={{ padding: '9px 16px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 600 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  style={{
                    padding: '9px 20px', borderRadius: 8, border: 'none',
                    background: actionModal.type === 'reject' ? '#ef4444' : '#16a34a',
                    color: '#fff', fontWeight: 700, cursor: 'pointer'
                  }}
                >
                  {actionLoading ? 'Processing...' : 'Confirm & Proceed'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
