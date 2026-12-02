import React from 'react'
import Sidebar from '../../components/superadmin/Sidebar'
import BranchFundTransfersView from '../../components/shared/BranchFundTransfersView'
import '../superadmin/superadmin.css'
import '../../pages/dashboard.css'

export default function SuperAdminBranchTransfers() {
  return (
    <div className="sa-page">
      <Sidebar />
      <div className="sa-content" style={{ background: '#f8fafc', minHeight: '100vh', flex: 1, overflowY: 'auto' }}>
        <BranchFundTransfersView role="superadmin" />
      </div>
    </div>
  )
}
