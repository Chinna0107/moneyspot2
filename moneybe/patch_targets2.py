with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'r') as f:
    content = f.read()

# Fix 1: POST /targets
post_old = """router.post('/targets', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const { user_id, month, year, target_amount } = req.body;"""

post_new = """router.post('/targets', authMiddleware, requireRole('is_admin'), async (req, res) => {
  try {
    const { user_id, target_amount } = req.body;
    const month = parseInt(req.body.month);
    const year = parseInt(req.body.year);"""
    
content = content.replace(post_old, post_new)

# Fix 2: GET /employee/target-history
history_old = """        COALESCE((SELECT target_amount FROM employee_targets WHERE user_id = $1 AND month = m.month AND year = m.year), 0) as target_amount,"""
history_new = """        COALESCE((SELECT target_amount FROM employee_targets WHERE user_id = $1 AND month::integer = m.month::integer AND year::integer = m.year::integer), 0) as target_amount,"""
content = content.replace(history_old, history_new)

# Fix 3: GET /employee/target
emp_old = """      WHERE et.user_id = $1 AND et.month = $2 AND et.year = $3"""
emp_new = """      WHERE et.user_id = $1 AND et.month::integer = $2::integer AND et.year::integer = $3::integer"""
content = content.replace(emp_old, emp_new)

with open('/Users/hemanthkancharla/moneybe/routes/dashboard.js', 'w') as f:
    f.write(content)

print("dashboard.js patched for targets")
