import React, { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  MdDashboard, MdInsights, MdStorefront, MdEmojiEvents,
  MdAccountBalance, MdPeople, MdSettings, MdAssessment, MdSecurity, MdLogout, MdChevronRight,
  MdLock, MdFactCheck, MdGppBad, MdNotificationsNone, MdRedeem, MdReceipt, MdPersonSearch,
  MdPhotoLibrary, MdWork, MdCalendarToday, MdMoneyOff, MdTrackChanges, MdSwapHoriz
} from 'react-icons/md'
import { useRoleBasedAuth } from '../../hooks/useRoleBasedAuth'
import { api } from '../../utils/api'
import { getTokenByRole, getUserByRole } from '../../utils/tokenUtils'
import logoImg from '../../assets/icons png/MS Logo.png'
import nameImg from '../../assets/icons png/Money Spot Logo.png'
import './Sidebar.css'

const NAV = [
  {
    group: 'Overview',
    items: [
      { to: '/superadmin/dashboard',    icon: <MdDashboard />,    label: 'Dashboard' },
      { to: '/superadmin/insights',     icon: <MdInsights />,     label: 'Performance Insights' },
      { to: '/superadmin/growth',       icon: <MdEmojiEvents />,  label: 'Growth & Degrowth' },
    ],
  },
  {
    group: 'Operations',
    items: [
      { to: '/superadmin/branches',     icon: <MdStorefront />,   label: 'Branch Management' },
      { to: '/superadmin/branch-transfers', icon: <MdSwapHoriz />, label: 'Branch Fund Transfers' },
      { to: '/superadmin/tracking',     icon: <MdEmojiEvents />,  label: 'Performance Tracking' },
      { to: '/superadmin/finance',      icon: <MdAccountBalance />,label: 'Financial Control' },
      { to: '/superadmin/verifications',icon: <MdFactCheck />,    label: 'Verifications' },
      { to: '/superadmin/employees',    icon: <MdPeople />,       label: 'Employee Management' },
      { to: '/superadmin/accountants',  icon: <MdPeople />,       label: 'Accountant Management' },
      { to: '/superadmin/accountant-reports', icon: <MdPeople />, label: 'Accountant Reports' },
      { to: '/superadmin/attendance',   icon: <MdFactCheck />,    label: 'Attendance' },
      { to: '/superadmin/leads',        icon: <MdAssessment />,   label: 'Lead Management' },
      { to: '/superadmin/pending-payments', icon: <MdMoneyOff />, label: 'Pending Payments' },
    ],
  },
  {
    group: 'Assessments',
    items: [
      { to: '/superadmin/create-assignment',  icon: <MdFactCheck />,    label: 'Create Assignment' },
      { to: '/superadmin/assignment-results', icon: <MdAssessment />,   label: 'Results & Scores' },
      { to: '/superadmin/assign-targets',     icon: <MdTrackChanges />, label: 'Assign Targets' },
    ],
  },
  {
    group: 'Configuration',
    items: [
      { to: '/superadmin/config',         icon: <MdSettings />,         label: 'Configuration' },
      { to: '/superadmin/notifications',  icon: <MdNotificationsNone />, label: 'Notifications' },
      { to: '/superadmin/gallery',        icon: <MdPhotoLibrary />,      label: 'Gallery' },
      { to: '/superadmin/careers',        icon: <MdWork />,              label: 'Careers' },
    ],
  },
  {
    group: 'Reports',
    items: [
      { to: '/superadmin/customers',    icon: <MdPeople />,       label: 'Customers (All)' },
      { to: '/superadmin/customer-reminders', icon: <MdPeople />,       label: 'Customer Reminders' },
      { to: '/superadmin/due-dates',    icon: <MdCalendarToday />,label: 'Bill Due Dates' },
      { to: '/superadmin/fraud',         icon: <MdGppBad />,       label: 'Fraud List' },
      { to: '/superadmin/transactions',   icon: <MdReceipt />,      label: 'Transactions' },
      { to: '/superadmin/customer-info',   icon: <MdPersonSearch />, label: 'Customer Info' },
      { to: '/superadmin/redemptions',   icon: <MdRedeem />,       label: 'Redemption List' },
      { to: '/superadmin/reports',      icon: <MdAssessment />,   label: 'Reports & Downloads' },
      { to: '/superadmin/security',     icon: <MdSecurity />,     label: 'Security & Control' },
    ],
  },
]

export default function Sidebar() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { logout } = useRoleBasedAuth()
  const [collapsed, setCollapsed] = useState(false)
  const user = getUserByRole('superadmin')

  const handleLogout = async () => {
    try {
      await api('/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${getTokenByRole('superadmin')}` },
      })
    } catch (_) {}
    logout('superadmin')
    navigate('/login/superadmin')
  }

  return (
    <aside className={`sa-sidebar ${collapsed ? 'collapsed' : ''}`}>
      {/* Brand */}
      <div className="sa-sidebar-brand">
        <img src={logoImg} alt="MoneySpot" className="sa-brand-logo" />
        {!collapsed && (
          <div className="sa-brand-text">
            <img src={nameImg} alt="MoneySpot" className="sa-brand-name-img" />
            <span className="sa-brand-role">
              <MdLock size={10} style={{ marginRight: 4 }} />Super Admin
            </span>
          </div>
        )}
        <button className="sa-collapse-btn" onClick={() => setCollapsed(c => !c)} title="Toggle sidebar">
          <MdChevronRight style={{ transform: collapsed ? 'rotate(0deg)' : 'rotate(180deg)', transition: 'transform 0.3s' }} />
        </button>
      </div>

      {/* User pill */}
      {!collapsed && (
        <div className="sa-user-pill">
          <div className="sa-user-avatar">{(user?.name || 'S')[0].toUpperCase()}</div>
          <div className="sa-user-info">
            <span className="sa-user-name">{user?.name || 'Super Admin'}</span>
            <span className="sa-user-email">{user?.email || ''}</span>
          </div>
        </div>
      )}

      {/* Nav */}
      <nav className="sa-sidebar-nav">
        {NAV.map(group => (
          <div key={group.group} className="sa-nav-group">
            {!collapsed && <span className="sa-nav-group-label">{group.group}</span>}
            {group.items.map(item => (
              <Link
                key={item.to}
                to={item.to}
                className={`sa-nav-link ${pathname.startsWith(item.to) ? 'active' : ''}`}
                title={collapsed ? item.label : ''}
              >
                <span className="sa-nav-icon">{item.icon}</span>
                {!collapsed && <span className="sa-nav-label">{item.label}</span>}
                {!collapsed && pathname.startsWith(item.to) && (
                  <span className="sa-nav-active-dot" />
                )}
              </Link>
            ))}
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="sa-sidebar-footer">
        <button className="sa-logout-btn" onClick={handleLogout} title="Logout">
          <MdLogout />
          {!collapsed && <span>Logout</span>}
        </button>
      </div>
    </aside>
  )
}
