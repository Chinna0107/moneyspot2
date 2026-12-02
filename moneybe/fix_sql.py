with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'r') as f:
    content = f.read()

# Fix superadmin query
# From: LEFT JOIN transactions t ON t.branch_id = b.id AND t.status = 'SUCCESS'
# To: LEFT JOIN users u ON u.branch = b.name LEFT JOIN transactions t ON t.employee_id = u.id
content = content.replace(
    "LEFT JOIN transactions t ON t.branch_id = b.id AND t.status = 'SUCCESS'",
    "LEFT JOIN users u ON u.branch = b.name\n      LEFT JOIN transactions t ON t.employee_id = u.id"
)

# Fix admin query
# From: LEFT JOIN transactions t ON t.user_id = u.id AND t.status = 'SUCCESS'
# To: LEFT JOIN transactions t ON t.employee_id = u.id
content = content.replace(
    "LEFT JOIN transactions t ON t.user_id = u.id AND t.status = 'SUCCESS'",
    "LEFT JOIN transactions t ON t.employee_id = u.id"
)

# Fix employee query
# From: FROM transactions WHERE user_id = $1 AND status = 'SUCCESS'
# To: FROM transactions WHERE employee_id = $1
content = content.replace(
    "FROM transactions WHERE user_id = $1 AND status = 'SUCCESS'",
    "FROM transactions WHERE employee_id = $1"
)
content = content.replace(
    "FROM transactions WHERE user_id = $1",
    "FROM transactions WHERE employee_id = $1"
)

with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'w') as f:
    f.write(content)

print("dashboard.js updated successfully")
