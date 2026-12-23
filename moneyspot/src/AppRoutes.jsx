import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { SuperAdminRoute, AdminRoute, EmployeeRoute, AccountantRoute } from './components/ProtectedRoute';

// Accountant Pages
import LoginAccountant from './pages/LoginAccountant';
import AccountantDashboard from './pages/accountant/AccountantDashboard';
import AccountantTransactions from './pages/accountant/AccountantTransactions';
import AccountantBalances from './pages/accountant/AccountantBalances';
import AccountantReports from './pages/accountant/AccountantReports';
import AccountantCoins from './pages/accountant/AccountantCoins';
import AccountantSidebar from './components/accountant/AccountantSidebar';
import AccountantsData from './pages/superadmin/AccountantsData';
import AccountantVerificationReports from './pages/shared/AccountantVerificationReports';
import SuperAdminSidebar from './components/superadmin/Sidebar';
import AdminSidebarComp from './components/admin/AdminSidebar';

// SuperAdmin Pages
import SuperAdminDashboard from './pages/superadmin/Dashboard';
import AdminsData from './pages/superadmin/AdminsData';
import EmployeesData from './pages/superadmin/EmployeesData';
import AttendanceData from './pages/superadmin/AttendanceData';
import ServicesData from './pages/superadmin/ServicesData';
import Insights from './pages/superadmin/Insights';
import Branches from './pages/superadmin/Branches';
import Tracking from './pages/superadmin/Tracking';
import Finance from './pages/superadmin/Finance';
import Configuration from './pages/superadmin/Configuration';
import Reports from './pages/superadmin/Reports';
import Security from './pages/superadmin/Security';
import FraudList from './pages/superadmin/FraudList';
import Notifications from './pages/superadmin/Notifications';
import RedemptionList from './pages/superadmin/RedemptionList';
import SuperAdminTransactions from './pages/superadmin/Transactions';

import SuperadminDueDates from './pages/superadmin/BillDueDates';

// Admin Pages
import AdminDashboard from './pages/admin/Dashboard';
import AdminInsights from './pages/admin/Insights';
import AdminTransactions from './pages/admin/Transactions';
import AdminFinance from './pages/admin/Finance';
import AdminCustomers from './pages/admin/Customers';
import AdminReports from './pages/admin/Reports';
import AdminSecurity from './pages/admin/Security';
import AdminConfig from './pages/admin/Config';
import CreateEmployee from './pages/admin/CreateEmployee';
import Requests from './pages/admin/Requests';
import EmployeeDetails from './pages/admin/EmployeeDetails';
import EmployeePerformance from './pages/admin/EmployeePerformance';
import EmployeeAttendance from './pages/admin/EmployeeAttendance';
import FinanceDashboard from './pages/admin/FinanceDashboard';
import Wallets from './pages/admin/Wallets';
import Ledger from './pages/admin/Ledger';
import CashFlow from './pages/admin/CashFlow';
import Expenses from './pages/admin/Expenses';
import Settlements from './pages/admin/Settlements';
import DailyClosing from './pages/admin/DailyClosing';
import Profit from './pages/admin/Profit';

import AdminDueDates from './pages/admin/BillDueDates';

// Employee Pages
import EmployeeDashboard from './pages/employee/Dashboard';
import CustomerInfo from './pages/employee/CustomerInfo';
import AddCustomer from './pages/employee/AddCustomer';
import Services from './pages/employee/Services';
import EmployeeReports from './pages/employee/EmployeeReports';
import Profile from './pages/employee/Profile';
import EmployeeNotifications from './pages/employee/Notifications';
import AdminNotifications from './pages/admin/Notifications';
import EmployeeSidebar from './components/employee/EmployeeSidebar';
import AdminSidebar from './components/admin/AdminSidebar';

import EmployeeDueDates from './pages/employee/BillDueDates';
import EmployeeVerifications from './pages/employee/Verifications';
import { EmployeeDashboardProvider } from './hooks/useEmployeeDashboardStore';

export default function AppRoutes() {
  return (
    <Routes>
      {/* SuperAdmin Routes */}
      <Route path="/superadmin/dashboard"  element={<SuperAdminRoute><SuperAdminDashboard /></SuperAdminRoute>} />
      <Route path="/superadmin/admins"     element={<SuperAdminRoute><AdminsData /></SuperAdminRoute>} />
      <Route path="/superadmin/employees"  element={<SuperAdminRoute><EmployeesData /></SuperAdminRoute>} />
      <Route path="/superadmin/accountants" element={<SuperAdminRoute><AccountantsData /></SuperAdminRoute>} />
      <Route path="/superadmin/accountant-reports" element={<SuperAdminRoute><AccountantVerificationReports Sidebar={SuperAdminSidebar} /></SuperAdminRoute>} />
      <Route path="/superadmin/attendance" element={<SuperAdminRoute><AttendanceData /></SuperAdminRoute>} />
      <Route path="/superadmin/services"   element={<SuperAdminRoute><ServicesData /></SuperAdminRoute>} />
      <Route path="/superadmin/insights"   element={<SuperAdminRoute><Insights /></SuperAdminRoute>} />
      <Route path="/superadmin/branches"   element={<SuperAdminRoute><Branches /></SuperAdminRoute>} />
      <Route path="/superadmin/tracking"   element={<SuperAdminRoute><Tracking /></SuperAdminRoute>} />
      <Route path="/superadmin/finance"    element={<SuperAdminRoute><Finance /></SuperAdminRoute>} />
      <Route path="/superadmin/config"         element={<SuperAdminRoute><Configuration /></SuperAdminRoute>} />
      <Route path="/superadmin/notifications"  element={<SuperAdminRoute><Notifications /></SuperAdminRoute>} />
      <Route path="/superadmin/reports"    element={<SuperAdminRoute><Reports /></SuperAdminRoute>} />
      <Route path="/superadmin/security"   element={<SuperAdminRoute><Security /></SuperAdminRoute>} />
      <Route path="/superadmin/fraud"      element={<SuperAdminRoute><FraudList /></SuperAdminRoute>} />
      <Route path="/superadmin/redemptions" element={<SuperAdminRoute><RedemptionList /></SuperAdminRoute>} />
      <Route path="/superadmin/transactions" element={<SuperAdminRoute><SuperAdminTransactions /></SuperAdminRoute>} />
      <Route path="/superadmin/due-dates"   element={<SuperAdminRoute><SuperadminDueDates /></SuperAdminRoute>} />

      {/* Admin Routes */}
      <Route path="/admin/dashboard"       element={<AdminRoute><AdminDashboard /></AdminRoute>} />
      <Route path="/admin/insights"        element={<AdminRoute><AdminInsights /></AdminRoute>} />
      <Route path="/admin/transactions"   element={<AdminRoute><AdminTransactions /></AdminRoute>} />
      <Route path="/admin/due-dates"      element={<AdminRoute><AdminDueDates /></AdminRoute>} />
      <Route path="/admin/finance"         element={<AdminRoute><FinanceDashboard /></AdminRoute>} />
      <Route path="/admin/finance/wallets"     element={<AdminRoute><Wallets /></AdminRoute>} />
      <Route path="/admin/finance/ledger"      element={<AdminRoute><Ledger /></AdminRoute>} />
      <Route path="/admin/finance/cashflow"    element={<AdminRoute><CashFlow /></AdminRoute>} />
      <Route path="/admin/finance/expenses"    element={<AdminRoute><Expenses /></AdminRoute>} />
      <Route path="/admin/finance/settlements" element={<AdminRoute><Settlements /></AdminRoute>} />
      <Route path="/admin/finance/closing"     element={<AdminRoute><DailyClosing /></AdminRoute>} />
      <Route path="/admin/finance/profit"      element={<AdminRoute><Profit /></AdminRoute>} />
      <Route path="/admin/customers"       element={<AdminRoute><AdminCustomers /></AdminRoute>} />
      <Route path="/admin/reports"         element={<AdminRoute><AdminReports /></AdminRoute>} />
      <Route path="/admin/accountant-reports" element={<AdminRoute><AccountantVerificationReports Sidebar={AdminSidebarComp} /></AdminRoute>} />
      <Route path="/admin/security"        element={<AdminRoute><AdminSecurity /></AdminRoute>} />
      <Route path="/admin/config"          element={<AdminRoute><AdminConfig /></AdminRoute>} />
      <Route path="/admin/create-employee" element={<AdminRoute><CreateEmployee /></AdminRoute>} />
      <Route path="/admin/requests"        element={<AdminRoute><Requests /></AdminRoute>} />
      <Route path="/admin/employees"     element={<AdminRoute><EmployeeDetails /></AdminRoute>} />
      <Route path="/admin/performance"     element={<AdminRoute><EmployeePerformance /></AdminRoute>} />
      <Route path="/admin/attendance"      element={<AdminRoute><EmployeeAttendance /></AdminRoute>} />
      <Route path="/admin/notifications"   element={<AdminRoute><AdminNotifications /></AdminRoute>} />

      {/* Employee Routes — wrapped in a single provider so dashboard data survives navigation */}
      <Route path="/employee/*" element={
        <EmployeeRoute>
          <EmployeeDashboardProvider>
            <Routes>
              <Route path="dashboard"      element={<EmployeeDashboard />} />
              <Route path="customer-info"  element={<CustomerInfo />} />
              <Route path="add-customer"   element={<AddCustomer />} />
              <Route path="services"       element={<Services />} />
              <Route path="verifications"  element={<EmployeeVerifications />} />
              <Route path="due-dates"      element={<EmployeeDueDates />} />
              <Route path="reports"        element={<EmployeeReports />} />
              <Route path="notifications"  element={<EmployeeNotifications />} />
              <Route path="profile"        element={<Profile Sidebar={EmployeeSidebar} />} />
            </Routes>
          </EmployeeDashboardProvider>
        </EmployeeRoute>
      } />
      <Route path="/admin/profile"          element={<AdminRoute><Profile Sidebar={AdminSidebar} isAdmin={true} /></AdminRoute>} />

      <Route path="/login/accountant" element={<LoginAccountant />} />
      <Route path="/accountant/dashboard" element={<AccountantRoute><AccountantDashboard /></AccountantRoute>} />
      <Route path="/accountant/pending" element={<AccountantRoute><AccountantTransactions status="pending" title="Pending Verifications" /></AccountantRoute>} />
      <Route path="/accountant/verified" element={<AccountantRoute><AccountantTransactions status="verified" title="Verified Transactions" /></AccountantRoute>} />
      <Route path="/accountant/missed" element={<AccountantRoute><AccountantTransactions status="missed" title="Missed Transactions" /></AccountantRoute>} />
      <Route path="/accountant/balances" element={<AccountantRoute><AccountantBalances /></AccountantRoute>} />
      <Route path="/accountant/reports" element={<AccountantRoute><AccountantReports /></AccountantRoute>} />
      <Route path="/accountant/coins" element={<AccountantRoute><AccountantCoins /></AccountantRoute>} />
      <Route path="/accountant/profile" element={<AccountantRoute><Profile Sidebar={AccountantSidebar} /></AccountantRoute>} />

      <Route path="*" element={<Navigate to="/login/superadmin" replace />} />
    </Routes>
  );
}
