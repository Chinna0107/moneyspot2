import React from 'react'
import AdminSidebar from '../../components/admin/AdminSidebar'
import BranchFundTransfersView from '../../components/shared/BranchFundTransfersView'
import '../../pages/dashboard.css'

export default function AdminBranchTransfers() {
  return (
    <div className="dash-page">
      <AdminSidebar />
      <div className="dash-content" style={{ background: '#f8fafc', minHeight: '100vh', flex: 1, overflowY: 'auto' }}>
        <BranchFundTransfersView role="admin" />
      </div>
    </div>
  )
}
