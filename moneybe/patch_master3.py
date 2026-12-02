with open('/Users/hemanthkancharla/moneybe/routes/master.js', 'r') as f:
    content = f.read()

# Add bill_due_date extraction at the top of the route
route_start = "router.post('/transactions', authMiddleware, async (req, res) => {\n  try {"
if route_start in content:
    content = content.replace(route_start, route_start + "\n    const bill_due_date = req.body.bill_due_date;")

# Add to VALUES array
values_search = "       parseFloat(total_collected) || 0, received_mode || null, acc_no || null,\n       wallet_inflow, wallet_outflow, platform_charge]"
if values_search in content:
    content = content.replace(values_search, "       parseFloat(total_collected) || 0, received_mode || null, acc_no || null,\n       wallet_inflow, wallet_outflow, platform_charge, bill_due_date || null]")

with open('/Users/hemanthkancharla/moneybe/routes/master.js', 'w') as f:
    f.write(content)
