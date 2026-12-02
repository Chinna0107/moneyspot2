import re

with open('/Users/hemanthkancharla/moneybe/routes/master.js', 'r') as f:
    content = f.read()

# 1. Add bill_due_date to destructuring of req.body
req_body_pattern = r"const {\s*customer_id, platform, bank, card, category, service_type, amount,\s*commission_pct, charge_pct, profit, note, cust_name, cust_pan, cust_aadhar, cust_mobile,\s*card_bank, card_last4, payment_mode, charges_pct, charges_amount, settled_amount,\s*bill_platform, bill_amount, bill_remaining, total_collected, received_mode, acc_no\s*} = req\.body"

if re.search(req_body_pattern, content):
    new_req_body = "    const { customer_id, platform, bank, card, category, service_type, amount, commission_pct, charge_pct, profit, note, cust_name, cust_pan, cust_aadhar, cust_mobile, card_bank, card_last4, payment_mode, charges_pct, charges_amount, settled_amount, bill_platform, bill_amount, bill_remaining, total_collected, received_mode, acc_no, bill_due_date } = req.body"
    content = re.sub(req_body_pattern, new_req_body, content)

# 2. Add to INSERT statement
insert_pattern = r"`INSERT INTO transactions\s*\(\s*employee_id, customer_id, platform, bank, card, category, service_type, amount,\s*commission_pct, charge_pct, profit, note, cust_name, cust_pan, cust_aadhar, cust_mobile,\s*card_bank, card_last4, payment_mode, charges_pct, charges_amount, settled_amount,\s*bill_platform, bill_amount, bill_remaining, total_collected, received_mode, acc_no,\s*wallet_inflow, wallet_outflow, platform_charge\)\s*VALUES \(\$1,\$2,\$3,\$4,\$5,\$6,\$7,\$8,\$9,\$10,\$11,\$12,\$13,\$14,\$15,\$16,\$17,\$18,\$19,\$20,\$21,\$22,\$23,\$24,\$25,\$26,\$27,\$28,\$29,\$30,\$31\)\s*RETURNING \*`"

insert_new = """`INSERT INTO transactions
         (employee_id, customer_id, platform, bank, card, category, service_type, amount,
          commission_pct, charge_pct, profit, note, cust_name, cust_pan, cust_aadhar, cust_mobile,
          card_bank, card_last4, payment_mode, charges_pct, charges_amount, settled_amount,
          bill_platform, bill_amount, bill_remaining, total_collected, received_mode, acc_no,
          wallet_inflow, wallet_outflow, platform_charge, bill_due_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32)
       RETURNING *`"""

if re.search(insert_pattern, content):
    content = re.sub(insert_pattern, insert_new, content)

# 3. Add to values array
values_pattern = r"wallet_inflow, wallet_outflow, platform_charge\]"
values_new = r"wallet_inflow, wallet_outflow, platform_charge, bill_due_date || null]"
if values_pattern in content:
    content = content.replace(values_pattern, values_new)

with open('/Users/hemanthkancharla/moneybe/routes/master.js', 'w') as f:
    f.write(content)

print("routes/master.js patched successfully.")
