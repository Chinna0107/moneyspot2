with open('/Users/hemanthkancharla/moneybe/routes/master.js', 'r') as f:
    content = f.read()

# Fix the destructuring: it might be spread across multiple lines.
old_destruct = "const {\n      customer_id, platform, bank, card, category, service_type, amount,\n      commission_pct, charge_pct, profit, note, cust_name, cust_pan, cust_aadhar, cust_mobile,\n      card_bank, card_last4, payment_mode, charges_pct, charges_amount, settled_amount,\n      bill_platform, bill_amount, bill_remaining, total_collected, received_mode, acc_no\n    } = req.body"

if old_destruct in content:
    new_destruct = "const {\n      customer_id, platform, bank, card, category, service_type, amount,\n      commission_pct, charge_pct, profit, note, cust_name, cust_pan, cust_aadhar, cust_mobile,\n      card_bank, card_last4, payment_mode, charges_pct, charges_amount, settled_amount,\n      bill_platform, bill_amount, bill_remaining, total_collected, received_mode, acc_no, bill_due_date\n    } = req.body"
    content = content.replace(old_destruct, new_destruct)
else:
    print("Could not find old destruct")

old_values = "       parseFloat(total_collected) || 0, received_mode || null, acc_no || null,\n       wallet_inflow, wallet_outflow, platform_charge]\n    )"

if old_values in content:
    new_values = "       parseFloat(total_collected) || 0, received_mode || null, acc_no || null,\n       wallet_inflow, wallet_outflow, platform_charge, bill_due_date || null]\n    )"
    content = content.replace(old_values, new_values)
else:
    print("Could not find old values")

with open('/Users/hemanthkancharla/moneybe/routes/master.js', 'w') as f:
    f.write(content)
