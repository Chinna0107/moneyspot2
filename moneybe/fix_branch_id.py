with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'r') as f:
    content = f.read()

content = content.replace("et.branch_id = $1 AND et.month = $2 AND et.year = $3", "et.branch = $1 AND et.month = $2 AND et.year = $3")
content = content.replace("INSERT INTO employee_targets (user_id, branch_id, month, year, target_amount, updated_at)", "INSERT INTO employee_targets (user_id, branch, month, year, target_amount, updated_at)")

with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'w') as f:
    f.write(content)

print("dashboard.js updated successfully")
