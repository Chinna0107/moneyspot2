# Branch-Filtered Access Control Summary

## Overview
The system implements role-based access control where branch admins can only see data from their assigned branch, while superadmins have access to all branches.

## Current Implementation

### 1. Employees (`/dashboard/employees`)
**Location**: `routes/dashboard.js` (lines 284-309)

**Logic**:
- **Branch Admin**: Only sees employees from their branch
- **Superadmin**: Sees all employees across all branches

```javascript
let branch = null
if (!req.user.is_superadmin) {
  const br = await pool.query('SELECT branch FROM users WHERE id=$1', [req.user.id])
  branch = br.rows[0]?.branch || null
}
const r = branch
  ? await pool.query('SELECT * FROM users WHERE is_employee=TRUE AND branch=$1', [branch])
  : await pool.query('SELECT * FROM users WHERE is_employee=TRUE')
```

### 2. Customers (`/customers/all` and `/customers/pending`)
**Location**: `routes/customers.js`

**Logic**:
- **Branch Admin**: Only sees customers from their branch
- **Superadmin**: Sees all customers across all branches

```javascript
if (!req.user.is_superadmin) {
  const br = await pool.query('SELECT branch FROM users WHERE id=$1', [req.user.id])
  const branch = br.rows[0]?.branch
  if (branch) {
    params.push(branch)
    query += ` AND c.branch=$${params.length}`
  }
}
```

## Data Distribution

### Employees by Branch
- **Bangalore HSR**: 3 employees
- **Kadapa Main**: 4 employees
- **Total**: 7 employees

### Customers by Branch
- **Bangalore HSR**: 5 customers
- **Kadapa Main**: 2 customers
- **Total**: 7 customers

## Access Control Matrix

| Role | Employees | Customers | Transactions | Finance | Settings |
|------|-----------|-----------|--------------|---------|----------|
| **Superadmin** | All branches | All branches | All branches | All branches | Full access |
| **Branch Admin** | Own branch only | Own branch only | Own branch only | Own branch only | Limited |
| **Employee** | No access | Approved only | Own only | No access | No access |

## Endpoints with Branch Filtering

### Already Implemented ✓
1. `GET /dashboard/employees` - Employee list
2. `GET /dashboard/employees/:id` - Employee details
3. `GET /customers/all` - All customers
4. `GET /customers/pending` - Pending customers
5. `GET /finance/summary` - Finance dashboard
6. `GET /finance/wallets` - Wallet list
7. `GET /finance/ledger` - Ledger entries
8. `GET /dashboard/admin/stats` - Admin dashboard stats
9. `GET /reports` - Transaction reports

### How It Works

#### For Branch Admins:
1. System fetches admin's branch from `users` table
2. All queries are filtered by `WHERE branch = $admin_branch`
3. Admin cannot see or modify data from other branches

#### For Superadmins:
1. No branch filter is applied
2. Can optionally filter by branch using query parameters
3. Full visibility across all branches

## Security Benefits

1. **Data Isolation**: Branch admins cannot access other branches' data
2. **Privacy**: Employee and customer data is protected per branch
3. **Accountability**: Each branch manages its own data
4. **Scalability**: Easy to add new branches without security concerns

## Testing Scenarios

### Test as Branch Admin (Bangalore HSR):
```bash
# Login as Bangalore HSR admin
# Expected: See only 3 employees, 5 customers from Bangalore HSR
GET /dashboard/employees
GET /customers/all
```

### Test as Branch Admin (Kadapa Main):
```bash
# Login as Kadapa Main admin
# Expected: See only 4 employees, 2 customers from Kadapa Main
GET /dashboard/employees
GET /customers/all
```

### Test as Superadmin:
```bash
# Login as superadmin
# Expected: See all 7 employees, 7 customers from all branches
GET /dashboard/employees
GET /customers/all
```

## Future Enhancements

1. **Branch Transfer**: Add ability to transfer employees/customers between branches
2. **Cross-Branch Reports**: Allow superadmin to generate comparative reports
3. **Branch Permissions**: Fine-grained permissions per branch
4. **Audit Logs**: Track which admin accessed what data

## Notes

- Branch filtering is applied at the database query level for security
- Cache keys include branch identifier to prevent data leakage
- All endpoints validate user's branch before returning data
- Superadmin bypass is explicitly checked with `is_superadmin` flag
