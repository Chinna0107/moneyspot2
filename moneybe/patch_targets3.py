with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'r') as f:
    content = f.read()

get_targets_old = """    const q = `
      SELECT et.user_id, et.target_amount, u.name as employee_name
      FROM employee_targets et
      JOIN users u ON u.id = et.user_id
      WHERE et.branch = $1 AND et.month = $2 AND et.year = $3
    `;"""

get_targets_new = """    const q = `
      SELECT et.user_id, et.target_amount, u.name as employee_name
      FROM employee_targets et
      JOIN users u ON u.id = et.user_id
      WHERE et.branch = $1 AND et.month::integer = $2::integer AND et.year::integer = $3::integer
    `;"""
content = content.replace(get_targets_old, get_targets_new)

with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'w') as f:
    f.write(content)

print("dashboard.js patched GET /targets")
