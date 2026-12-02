# Frontend Integration Guide

## 1. Customer Coins Display

### Admin/Superadmin Customer List
**Endpoint:** `GET /customers/all` or `GET /customers/superadmin/all`

**New Field in Response:**
```javascript
{
  id: 123,
  name: "J Sukumar",
  email: "customer@example.com",
  phone: "9885582622",
  pan: "DLEPS9000L",
  coins: 150,  // ← NEW FIELD
  // ... other fields
}
```

**Display Example:**
```jsx
<div className="customer-card">
  <h3>{customer.name}</h3>
  <p>PAN: {customer.pan}</p>
  <p>Mobile: {customer.phone}</p>
  <p>Coins: {customer.coins || 0}</p>  {/* Show coins */}
</div>
```

### Single Customer Detail
**Endpoint:** `GET /customers/:id`

**Response includes:**
```javascript
{
  id: 123,
  name: "J Sukumar",
  coins: 150,  // ← Customer's coins
  // ... other fields
}
```

### Transaction Reports with Customer Details
**Endpoint:** `GET /dashboard/reports`

**Each transaction now includes:**
```javascript
{
  id: 179,
  customer_name: "J Sukumar",
  customer_coins: 150,  // ← NEW FIELD
  cust_pan: "DLEPS9000L",
  cust_mobile: "9885582622",
  // ... other transaction fields
}
```

**Display in Transaction Table:**
```jsx
<tr>
  <td>{txn.id}</td>
  <td>{txn.customer_name}</td>
  <td>{txn.cust_mobile}</td>
  <td>Coins: {txn.customer_coins || 0}</td>  {/* Show customer coins */}
  <td>₹{txn.amount}</td>
</tr>
```

---

## 2. Employee Transaction Filter

### For Regular Employees (Non-Admin)
**Endpoint:** `GET /dashboard/reports`

**Behavior:**
- Automatically filters to show ONLY their own transactions
- No need to pass `employee_id` parameter
- Backend enforces this filter based on JWT token

**Frontend Code:**
```javascript
// For regular employees - no special parameters needed
const response = await fetch('/dashboard/reports', {
  headers: { Authorization: `Bearer ${token}` }
});
// Will automatically return only their transactions
```

### For Admins/Superadmins
**Endpoint:** `GET /dashboard/reports?employee_id=123`

**Behavior:**
- Can view all transactions
- Can filter by specific employee using `employee_id` query parameter

**Frontend Code:**
```javascript
// Admin viewing specific employee's transactions
const response = await fetch(`/dashboard/reports?employee_id=${selectedEmployeeId}`, {
  headers: { Authorization: `Bearer ${token}` }
});
```

### UI Recommendations
```jsx
// Show employee filter only for admins
{user.is_admin && (
  <select onChange={(e) => setEmployeeFilter(e.target.value)}>
    <option value="">All Employees</option>
    {employees.map(emp => (
      <option value={emp.id}>{emp.name}</option>
    ))}
  </select>
)}

// Regular employees don't see this filter
```

---

## 3. GST Display in Reports

### Transaction Reports Summary
**Endpoint:** `GET /dashboard/reports`

**New Response Structure:**
```javascript
{
  transactions: [...],
  totals: {
    amount: 15000,
    profit: 97.5,
    charges_amount: 300,
    count: 1,
    netProfit: 97.5,      // ← NEW
    gst: 17.55,           // ← NEW (18% of netProfit)
    profitWithGst: 115.05 // ← NEW (netProfit + gst)
  },
  platformSummary: [...],
  serviceSummary: [...]
}
```

### Display Example
```jsx
<div className="profit-summary">
  <div className="row">
    <span>Net Profit:</span>
    <span>₹{totals.netProfit.toFixed(2)}</span>
  </div>
  <div className="row">
    <span>GST (18%):</span>
    <span>₹{totals.gst.toFixed(2)}</span>
  </div>
  <div className="row total">
    <span>Total Profit (with GST):</span>
    <span>₹{totals.profitWithGst.toFixed(2)}</span>
  </div>
</div>
```

### Single Transaction Detail
**Endpoint:** `GET /dashboard/reports/:id`

**Response:**
```javascript
{
  id: 179,
  amount: 15000,
  profit: 97.5,
  netProfit: 97.5,      // ← NEW
  gst: 17.55,           // ← NEW
  profitWithGst: 115.05, // ← NEW
  customer_name: "J Sukumar",
  customer_coins: 150,   // ← NEW
  // ... other fields
}
```

### Display in Transaction Detail Card
```jsx
<div className="transaction-detail">
  <h2>Transaction #{txn.id}</h2>
  
  <section className="customer-info">
    <h3>Customer Details</h3>
    <p>Name: {txn.customer_name || txn.cust_name}</p>
    <p>PAN: {txn.cust_pan}</p>
    <p>Mobile: {txn.cust_mobile}</p>
    <p>Coins: {txn.customer_coins || 0}</p>  {/* Show coins */}
  </section>

  <section className="financial-info">
    <h3>Financial Details</h3>
    <p>Transaction Amount: ₹{txn.amount}</p>
    <p>Charges (2%): ₹{txn.charges_amount}</p>
    <p>Settled Amount: ₹{txn.settled_amount}</p>
    
    <div className="profit-breakdown">
      <p>Net Profit: ₹{txn.netProfit.toFixed(2)}</p>
      <p>GST (18%): ₹{txn.gst.toFixed(2)}</p>
      <p className="total">Total Profit: ₹{txn.profitWithGst.toFixed(2)}</p>
    </div>
  </section>
</div>
```

---

## Complete Example: Transaction Report Page

```jsx
import React, { useState, useEffect } from 'react';

function TransactionReports({ user }) {
  const [reports, setReports] = useState(null);
  const [employeeFilter, setEmployeeFilter] = useState('');

  useEffect(() => {
    fetchReports();
  }, [employeeFilter]);

  const fetchReports = async () => {
    const url = user.is_admin && employeeFilter
      ? `/dashboard/reports?employee_id=${employeeFilter}`
      : '/dashboard/reports';
    
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await response.json();
    setReports(data);
  };

  if (!reports) return <div>Loading...</div>;

  return (
    <div className="reports-page">
      <h1>Transaction Reports</h1>

      {/* Employee filter - only for admins */}
      {user.is_admin && (
        <div className="filters">
          <select 
            value={employeeFilter} 
            onChange={(e) => setEmployeeFilter(e.target.value)}
          >
            <option value="">All Employees</option>
            {/* Load employees list */}
          </select>
        </div>
      )}

      {/* Summary with GST */}
      <div className="summary-card">
        <h2>Summary</h2>
        <p>Total Transactions: {reports.totals.count}</p>
        <p>Total Amount: ₹{reports.totals.amount.toLocaleString()}</p>
        <p>Net Profit: ₹{reports.totals.netProfit.toFixed(2)}</p>
        <p>GST (18%): ₹{reports.totals.gst.toFixed(2)}</p>
        <p className="highlight">
          Total Profit (with GST): ₹{reports.totals.profitWithGst.toFixed(2)}
        </p>
      </div>

      {/* Transactions table */}
      <table className="transactions-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Date</th>
            <th>Customer</th>
            <th>Customer Coins</th>
            <th>Amount</th>
            <th>Profit</th>
          </tr>
        </thead>
        <tbody>
          {reports.transactions.map(txn => (
            <tr key={txn.id}>
              <td>#{txn.id}</td>
              <td>{new Date(txn.created_at).toLocaleString()}</td>
              <td>
                {txn.customer_name || txn.cust_name}<br/>
                <small>{txn.cust_mobile}</small>
              </td>
              <td>{txn.customer_coins || 0} coins</td>
              <td>₹{txn.amount.toLocaleString()}</td>
              <td>₹{txn.profit.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default TransactionReports;
```

---

## Migration Required

Before deploying frontend changes, ensure backend migration is run:

```bash
psql -U your_user -d your_database -f migration_customer_coins.sql
```

Or manually:
```sql
ALTER TABLE customers ADD COLUMN IF NOT EXISTS coins INTEGER DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_customers_coins ON customers(coins);
```
