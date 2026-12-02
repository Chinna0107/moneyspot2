import React from 'react'
import EmployeeSidebar from '../../components/employee/EmployeeSidebar'
import BranchFundTransfersView from '../../components/shared/BranchFundTransfersView'
import '../../pages/dashboard.css'

export default function EmployeeBranchTransfers() {
  return (
    <div className="dash-page">
      <EmployeeSidebar />
      <div className="dash-content" style={{ background: '#f8fafc', minHeight: '100vh', flex: 1, overflowY: 'auto' }}>
        <BranchFundTransfersView role="employee" />
      </div>
    </div>
  )
}
