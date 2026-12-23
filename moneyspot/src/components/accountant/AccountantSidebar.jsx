import { useState } from 'react'
import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import {
  MdDashboard, MdPendingActions, MdCheckCircle, MdCancel,
  MdAccountBalanceWallet, MdAssessment, MdMonetizationOn,
  MdPerson, MdLogout, MdChevronLeft, MdChevronRight
} from 'react-icons/md'
import { useRoleBasedAuth } from '../../hooks/useRoleBasedAuth'
import { getUserByRole } from '../../utils/tokenUtils'
import logoImg from '../../assets/icons png/MS Logo.png'
import nameImg from '../../assets/icons png/Money Spot Logo.png'
import '../superadmin/Sidebar.css'

const navGroups = [
  {
    group: 'OVERVIEW',
    items: [
      { to: '/accountant/dashboard', label: 'Dashboard', icon: <MdDashboard /> },
    ],
  },
  {
    group: 'VERIFICATIONS',
    items: [
      { to: '/accountant/pending', label: 'Pending Verifications', icon: <MdPendingActions /> },
      { to: '/accountant/verified', label: 'Verified Transactions', icon: <MdCheckCircle /> },
      { to: '/accountant/missed', label: 'Missed Transactions', icon: <MdCancel /> },
    ],
  },
  {
    group: 'ACCOUNTS & REPORTS',
    items: [
      { to: '/accountant/balances', label: 'Opening & Closing Balances', icon: <MdAccountBalanceWallet /> },
      { to: '/accountant/platforms', label: 'Platform Performance', icon: <MdAssessment /> },
      { to: '/accountant/reports', label: 'Daily Reports', icon: <MdAssessment /> },
      { to: '/accountant/coins', label: 'MS Coins', icon: <MdMonetizationOn /> },
      { to: '/accountant/profile', label: 'Profile', icon: <MdPerson /> },
    ],
  },
]

export default function AccountantSidebar() {
  const [collapsed, setCollapsed] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { logout } = useRoleBasedAuth()
  const user = getUserByRole('accountant')

  const handleLogout = () => {
    logout('accountant')
    navigate('/login/accountant')
  }

  return (
    <aside className={`sa-sidebar ${collapsed ? 'collapsed' : ''}`}>
      <div className="sa-sidebar-brand">
        <img src={logoImg} alt="MoneySpot" className="sa-brand-logo" />
        {!collapsed && (
          <div className="sa-brand-text">
            <img src={nameImg} alt="MoneySpot" className="sa-brand-name-img" />
            <span className="sa-brand-role">ACCOUNTANT</span>
          </div>
        )}
        <button className="sa-collapse-btn" onClick={() => setCollapsed(c => !c)} title="Toggle sidebar">
          {collapsed ? <MdChevronRight size={18} /> : <MdChevronLeft size={18} />}
        </button>
      </div>

      {!collapsed && (
        <div className="sa-user-pill">
          <div className="sa-user-avatar">{(user?.name || 'A')[0].toUpperCase()}</div>
          <div className="sa-user-info">
            <span className="sa-user-name">{user?.name || 'Accountant'}</span>
            <span className="sa-user-email">{user?.email || ''}</span>
          </div>
        </div>
      )}

      <nav className="sa-sidebar-nav">
        {navGroups.map(group => (
          <div key={group.group} className="sa-nav-group">
            {!collapsed && <span className="sa-nav-group-label">{group.group}</span>}
            {group.items.map(item => {
              const active = pathname.startsWith(item.to)
              return (
                <NavLink key={item.to} to={item.to} className={`sa-nav-link ${active ? 'active' : ''}`}>
                  <span className="sa-nav-icon">{item.icon}</span>
                  {!collapsed && <span className="sa-nav-label">{item.label}</span>}
                  {active && !collapsed && <span className="sa-nav-active-dot" />}
                </NavLink>
              )
            })}
          </div>
        ))}
      </nav>

      <div className="sa-sidebar-footer">
        <button onClick={handleLogout} className="sa-logout-btn">
          <MdLogout size={18} />
          {!collapsed && <span>Logout</span>}
        </button>
      </div>
    </aside>
  )
}
