import { useState, useEffect } from 'react'
import Sidebar from '../../components/superadmin/Sidebar'
import S3Upload from '../../components/shared/S3Upload'
import { useBranches } from '../../hooks/useSuperAdmin'
import { exportToExcel, exportToPDF } from '../../utils/exportUtils'
import config from '../../config'
import { getCurrentToken } from '../../utils/tokenUtils'
import '../accountant/Accountant.css'
import '../dashboard.css'

export default function AccountantsData() {
  const [accountants, setAccountants] = useState([])
  const { branches: branchList } = useBranches()
  const branches = (branchList || []).map(b => b.name || b)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterBranch, setFilterBranch] = useState('all')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const emptyForm = {
    name: '', email: '', mobile: '', pan: '', aadhar: '',
    password: '', mpin: '', branches: [],
    pan_img_url: '', aadhar_img_url: '', docx_url: '', resume_url: '', photo_url: ''
  }
  const [form, setForm] = useState(emptyForm)

  const headers = () => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${getCurrentToken()}`
  })

  const fetchData = async () => {
    setLoading(true)
    try {
      const accRes = await fetch(`${config.API_URL}/accountant/list`, { headers: headers() })
      if (accRes.ok) setAccountants(await accRes.json())
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchData() }, [])

  const toggleBranch = (branchName) => {
    setForm(prev => ({
      ...prev,
      branches: prev.branches.includes(branchName)
        ? prev.branches.filter(b => b !== branchName)
        : [...prev.branches, branchName]
    }))
  }

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm)
    setError('')
    setShowModal(true)
  }

  const openEdit = (acc) => {
    setEditing(acc)
    const assigned = Array.isArray(acc.assigned_branches) && acc.assigned_branches.length
      ? acc.assigned_branches
      : (acc.branch ? acc.branch.split(',').map(b => b.trim()).filter(Boolean) : [])
    setForm({
      name: acc.name || '',
      email: acc.email || '',
      mobile: acc.mobile || '',
      pan: acc.pan || '',
      aadhar: acc.aadhar || '',
      password: '',
      mpin: '',
      branches: assigned,
      pan_img_url: acc.pan_img_url || '',
      aadhar_img_url: acc.aadhar_img_url || '',
      docx_url: acc.docx_url || '',
      resume_url: acc.resume_url || '',
      photo_url: acc.photo_url || ''
    })
    setError('')
    setShowModal(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    if (form.branches.length === 0) {
      setError('Please select at least one branch')
      return
    }
    try {
      const url = editing
        ? `${config.API_URL}/accountant/${editing.id}`
        : `${config.API_URL}/accountant/create`
      const method = editing ? 'PUT' : 'POST'
      const res = await fetch(url, {
        method,
        headers: headers(),
        body: JSON.stringify(form)
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to save accountant')
      setSuccess(editing ? 'Accountant updated successfully' : 'Accountant created successfully')
      setShowModal(false)
      fetchData()
    } catch (err) {
      setError(err.message)
    }
  }

  const handleToggleActive = async (id) => {
    try {
      const res = await fetch(`${config.API_URL}/accountant/${id}/toggle`, {
        method: 'PATCH',
        headers: headers()
      })
      if (res.ok) fetchData()
    } catch (_) {}
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#f8fafc' }}>
      <Sidebar />
      <main className="sa-main" style={{ flex: 1, padding: '24px', color: '#0f172a' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>Accountant Management</h1>
            <p style={{ margin: '4px 0 0', color: '#64748b' }}>
              Create and manage accountants with multi-branch access
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={() => exportToExcel(
              'accountants-list',
              ['Name', 'Email', 'Mobile', 'PAN', 'Aadhar', 'Branches', 'MS Coins', 'Status'],
              accountants.map(a => [a.name, a.email, a.mobile, a.pan, a.aadhar, a.branch || '', a.coins || 0, a.is_active ? 'Active' : 'Inactive'])
            )} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #16a34a', background: '#f0fdf4', color: '#166534', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              Export Excel
            </button>
            <button type="button" onClick={() => exportToPDF(
              'Accountants List',
              ['Name', 'Email', 'Mobile', 'Branches', 'MS Coins', 'Status'],
              accountants.map(a => [a.name, a.email, a.mobile, a.branch || '', a.coins || 0, a.is_active ? 'Active' : 'Inactive'])
            )} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #dc2626', background: '#fef2f2', color: '#991b1b', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              Export PDF
            </button>
            <button onClick={openCreate} className="acc-btn-primary">
              + Create Accountant
            </button>
          </div>
        </div>

        <div className="acc-stats-grid" style={{ marginBottom: 18 }}>
          <div className="acc-stat-card">
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Total Accountants</div>
            <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{accountants.length}</div>
          </div>
          <div className="acc-stat-card">
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Active</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#16a34a', marginTop: 4 }}>{accountants.filter(a => a.is_active).length}</div>
          </div>
          <div className="acc-stat-card">
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Inactive</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#dc2626', marginTop: 4 }}>{accountants.filter(a => !a.is_active).length}</div>
          </div>
          <div className="acc-stat-card">
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Total MS Coins</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#eab308', marginTop: 4 }}>{accountants.reduce((s, a) => s + Number(a.coins || 0), 0)}</div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
          <input type="text" placeholder="Search name, email, mobile, PAN..." value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', minWidth: 240 }} />
          <select value={filterBranch} onChange={e => setFilterBranch(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff' }}>
            <option value="all">All Branches</option>
            {branches.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>

        {success && <div style={{ background: '#dcfce7', color: '#166534', padding: '10px 14px', borderRadius: 8, marginBottom: 16 }}>{success}</div>}
        {error && !showModal && <div style={{ background: '#fee2e2', color: '#991b1b', padding: '10px 14px', borderRadius: 8, marginBottom: 16 }}>{error}</div>}

        <div className="acc-card">
          <table className="acc-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Mobile</th>
                <th>PAN / Aadhar</th>
                <th>Assigned Branches</th>
                <th>MS Coins</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center' }}>Loading...</td></tr>
              ) : accountants.length === 0 ? (
                <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No accountants created yet.</td></tr>
              ) : accountants.filter(acc => {
                if (filterBranch !== 'all') {
                  const assigned = Array.isArray(acc.assigned_branches) && acc.assigned_branches.length
                    ? acc.assigned_branches
                    : (acc.branch ? acc.branch.split(',').map(b => b.trim()).filter(Boolean) : [])
                  if (!assigned.includes(filterBranch)) return false
                }
                if (search.trim()) {
                  const q = search.trim().toLowerCase()
                  if (!(acc.name || '').toLowerCase().includes(q) && !(acc.email || '').toLowerCase().includes(q) && !(acc.mobile || '').includes(q) && !(acc.pan || '').toLowerCase().includes(q)) return false
                }
                return true
              }).map(acc => {
                const assigned = Array.isArray(acc.assigned_branches) && acc.assigned_branches.length
                  ? acc.assigned_branches
                  : (acc.branch ? acc.branch.split(',').map(b => b.trim()).filter(Boolean) : [])
                return (
                  <tr key={acc.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: 12, fontWeight: 600 }}>{acc.name}</td>
                    <td style={{ padding: 12 }}>{acc.email}</td>
                    <td style={{ padding: 12 }}>{acc.mobile}</td>
                    <td style={{ padding: 12 }}>{acc.pan} / {acc.aadhar}</td>
                    <td style={{ padding: 12 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {assigned.map(b => (
                          <span key={b} style={{
                            background: '#eff6ff', color: '#1d4ed8', padding: '2px 8px',
                            borderRadius: 12, fontSize: 12, fontWeight: 500
                          }}>{b}</span>
                        ))}
                      </div>
                    </td>
                    <td style={{ padding: 12, fontWeight: 700, color: '#eab308' }}>
                      {acc.coins || 0}
                    </td>
                    <td style={{ padding: 12 }}>
                      <span style={{
                        background: acc.is_active ? '#dcfce7' : '#fee2e2',
                        color: acc.is_active ? '#166534' : '#991b1b',
                        padding: '3px 10px', borderRadius: 12, fontSize: 12, fontWeight: 600
                      }}>
                        {acc.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ padding: 12, display: 'flex', gap: 8 }}>
                      <button onClick={() => openEdit(acc)} style={{
                        padding: '5px 10px', borderRadius: 6, border: '1px solid #cbd5e1',
                        background: '#fff', cursor: 'pointer', fontSize: 12
                      }}>Edit</button>
                      <button onClick={() => handleToggleActive(acc.id)} style={{
                        padding: '5px 10px', borderRadius: 6, border: 'none',
                        background: acc.is_active ? '#fef2f2' : '#f0fdf4',
                        color: acc.is_active ? '#dc2626' : '#16a34a',
                        cursor: 'pointer', fontSize: 12, fontWeight: 600
                      }}>
                        {acc.is_active ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {showModal && (
          <div style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16
          }}>
            <div style={{
              background: '#fff', borderRadius: 12, padding: 24, width: '100%', maxWidth: 560,
              maxHeight: '90vh', overflowY: 'auto'
            }}>
              <h2 style={{ marginTop: 0 }}>{editing ? 'Edit Accountant' : 'Create Accountant'}</h2>
              {error && <div style={{ background: '#fee2e2', color: '#991b1b', padding: 10, borderRadius: 8, marginBottom: 12 }}>{error}</div>}
              <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Full Name *</label>
                    <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                      style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Email *</label>
                    <input type="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })}
                      style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Mobile *</label>
                    <input required value={form.mobile} onChange={e => setForm({ ...form, mobile: e.target.value })}
                      style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>PAN *</label>
                    <input required value={form.pan} onChange={e => setForm({ ...form, pan: e.target.value.toUpperCase() })}
                      style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Aadhar *</label>
                    <input required value={form.aadhar} onChange={e => setForm({ ...form, aadhar: e.target.value })}
                      style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>
                      Password {editing ? '(leave blank to keep)' : '*'}
                    </label>
                    <input type="password" required={!editing} value={form.password}
                      onChange={e => setForm({ ...form, password: e.target.value })}
                      style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>
                      4-Digit MPIN {editing ? '(leave blank to keep)' : '*'}
                    </label>
                    <input type="password" maxLength={4} required={!editing} value={form.mpin}
                      onChange={e => setForm({ ...form, mpin: e.target.value.replace(/\D/g, '') })}
                      style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 6 }}>
                    Select Branches (Multiple) *
                  </label>
                  <div style={{
                    display: 'flex', flexWrap: 'wrap', gap: 8, padding: 10,
                    border: '1px solid #cbd5e1', borderRadius: 8, maxHeight: 140, overflowY: 'auto'
                  }}>
                    {branches.map(b => {
                      const selected = form.branches.includes(b)
                      return (
                        <button type="button" key={b} onClick={() => toggleBranch(b)} style={{
                          padding: '5px 12px', borderRadius: 16, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                          border: selected ? '1px solid #2563eb' : '1px solid #cbd5e1',
                          background: selected ? '#2563eb' : '#f8fafc',
                          color: selected ? '#fff' : '#334155'
                        }}>
                          {selected ? '✓ ' : '+ '}{b}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 6 }}>
                    Documents &amp; Photo
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                    <S3Upload label="PAN Card" icon="🆔" value={form.pan_img_url}
                      folder="moneyspot/accountants" onUpload={(url) => setForm(f => ({ ...f, pan_img_url: url }))} />
                    <S3Upload label="Aadhar Card" icon="🪪" value={form.aadhar_img_url}
                      folder="moneyspot/accountants" onUpload={(url) => setForm(f => ({ ...f, aadhar_img_url: url }))} />
                    <S3Upload label="Document (DOCX/PDF)" icon="📄" value={form.docx_url}
                      folder="moneyspot/accountants" onUpload={(url) => setForm(f => ({ ...f, docx_url: url }))} />
                    <S3Upload label="Resume" icon="📋" value={form.resume_url}
                      folder="moneyspot/accountants" onUpload={(url) => setForm(f => ({ ...f, resume_url: url }))} />
                    <S3Upload label="Photo" icon="📸" value={form.photo_url}
                      folder="moneyspot/accountants" onUpload={(url) => setForm(f => ({ ...f, photo_url: url }))} />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                  <button type="button" onClick={() => setShowModal(false)} style={{
                    padding: '8px 16px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer'
                  }}>Cancel</button>
                  <button type="submit" style={{
                    padding: '8px 18px', borderRadius: 6, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600, cursor: 'pointer'
                  }}>{editing ? 'Save Changes' : 'Create Accountant'}</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
