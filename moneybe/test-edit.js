require('dotenv').config()
const { Pool } = require('pg')
const pool = new Pool({ connectionString: process.env.DATABASE_URL })

async function run() {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    
    // Setup dummy req
    const req = {
      params: { id: 18127 },
      user: { id: 2, branch: 'Kadapa Main' },
      body: {
        note: null,
        platform: 'Bankit Cashfree1',
        bank: null,
        card: 'Mastercard',
        card_bank: 'AU Small Finance',
        card_last4: '1234',
        payment_mode: 'Bank Account',
        received_mode: null,
        amount: '10000.00',
        charges_pct: '2.70',
        charges_amount: '270.00',
        settled_amount: '9700.00',
        bill_platform: null,
        bill_amount: '0.00',
        bill_remaining: '0.00',
        total_collected: '270.00',
        acc_no: null
      }
    }
    const { note, platform, bank, card, card_bank, card_last4, payment_mode, received_mode, amount, charges_pct, charges_amount, settled_amount, bill_platform, bill_amount, bill_remaining, total_collected, acc_no } = req.body

    const txnR = await client.query('SELECT * FROM transactions WHERE id=$1 FOR UPDATE', [req.params.id])
    if (!txnR.rows.length) {
      console.log('Txn not found')
      await client.query('ROLLBACK')
      return
    }
    const oldTxn = txnR.rows[0]
    const branch = req.user.branch || 'Kadapa Main'

    // 1. Reverse existing ledger entries
    const oldLedgers = await client.query(`SELECT * FROM ledger WHERE ref_type='txn' AND ref_id=$1`, [oldTxn.id])
    for (let l of oldLedgers.rows) {
      const revType = l.type === 'credit' ? 'debit' : 'credit'
      const wR = await client.query(`SELECT balance FROM wallets WHERE id=$1 FOR UPDATE`, [l.wallet_id])
      if (wR.rows.length) {
        const prev = parseFloat(wR.rows[0].balance)
        const amt_l = parseFloat(l.amount)
        const newBal = parseFloat((revType === 'credit' ? prev + amt_l : prev - amt_l).toFixed(2))
        await client.query(`UPDATE wallets SET balance=$1 WHERE id=$2`, [newBal, l.wallet_id])
        await client.query(`
          INSERT INTO ledger (branch, wallet_id, wallet_name, type, amount, balance, remarks, ref_type, ref_id)
          VALUES ($1,$2,$3,$4,$5,$6,$7,'txn',$8)
        `, [branch, l.wallet_id, l.wallet_name, revType, amt_l, newBal, `Reversal of Txn #${oldTxn.id} due to edit`, oldTxn.id])
      }
    }

    const amt = parseFloat(amount) || 0
    const charge_pct = parseFloat(oldTxn.charge_pct) || 0
    const customer_charges = parseFloat(charges_amount) || 0
    const platform_charge = parseFloat((amt * charge_pct / 100).toFixed(2))
    const profit = parseFloat((customer_charges - platform_charge).toFixed(2))
    const wallet_inflow = parseFloat((amt + customer_charges).toFixed(2))
    const wallet_outflow = parseFloat((amt + platform_charge).toFixed(2))

    const r = await client.query(
      `UPDATE transactions SET
        note=$1, platform=$2, bank=$3, card=$4, card_bank=$5, card_last4=$6,
        payment_mode=$7, received_mode=$8, amount=$9, charges_pct=$10,
        charges_amount=$11, settled_amount=$12, bill_platform=$13,
        bill_amount=$14, bill_remaining=$15, total_collected=$16, acc_no=$17,
        profit=$18, wallet_inflow=$19, wallet_outflow=$20, platform_charge=$21,
        is_edited=TRUE, edited_at=NOW(), edited_by=$23
       WHERE id=$22 RETURNING *`,
      [
        note || null, platform || null, bank || null, card || null, card_bank || null, card_last4 || null,
        payment_mode || null, received_mode || null, amt, parseFloat(charges_pct) || 0,
        customer_charges, parseFloat(settled_amount) || 0, bill_platform || null,
        parseFloat(bill_amount) || 0, parseFloat(bill_remaining) || 0, parseFloat(total_collected) || 0, acc_no || null,
        profit, wallet_inflow, wallet_outflow, platform_charge,
        oldTxn.id, req.user.id
      ]
    )
    const txn = r.rows[0]

    const walletCache = {}
    const getOrCreateWallet = async (name) => {
      if (!name) return null
      const key = name.toLowerCase().replace(/\s+/g, '')
      if (walletCache[key]) return walletCache[key]
      let wR = await client.query(`SELECT id, name, balance FROM wallets WHERE branch=$1 AND LOWER(REPLACE(name,' ',''))=LOWER(REPLACE($2,' ','')) AND is_active=TRUE LIMIT 1`, [branch, name])
      if (!wR.rows.length) {
        wR = await client.query(`INSERT INTO wallets (branch, name, balance) VALUES ($1,$2,0) RETURNING id, name, balance`, [branch, name])
      }
      walletCache[key] = wR.rows[0]
      return walletCache[key]
    }

    const ledgerEntry = async (wallet, type, amt_l, remarks) => {
      if (!wallet || amt_l <= 0) return
      const prev   = parseFloat(wallet.balance)
      const newBal = parseFloat((type === 'credit' ? prev + amt_l : prev - amt_l).toFixed(2))
      await client.query('UPDATE wallets SET balance=$1 WHERE id=$2', [newBal, wallet.id])
      wallet.balance = newBal
      await client.query(
        `INSERT INTO ledger (branch, wallet_id, wallet_name, type, amount, balance, remarks, ref_type, ref_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'txn',$8)`,
        [branch, wallet.id, wallet.name, type, amt_l, newBal, remarks, txn.id]
      )
    }

    const BANK_MODES     = ['bank', 'upi', 'neft', 'imps', 'rtgs', 'cheque', 'netbanking', 'bankaccount']
    const isBankMode     = (m) => m && BANK_MODES.some(b => m.toLowerCase().replace(/\s+/g,'') === b)
    const isCashMode     = (m) => m && m.toLowerCase().trim() === 'cash'
    const isSamePlatform = (m, p) => m && p && m.toLowerCase().replace(/\s+/g,'') === p.toLowerCase().replace(/\s+/g,'')
    const BANK_PLATFORMS = ['phonepay', 'phonepe', 'gpay', 'googlepay', 'sbinetbanking']
    const isBankPlatform = (name) => name && BANK_PLATFORMS.includes(name.toLowerCase().replace(/\s+/g,''))
    const resolveWallet = async (name) => {
      if (!name) return null
      if (isCashMode(name))                    return getOrCreateWallet('Cash in Hand')
      if (isBankMode(name) || isBankPlatform(name)) return getOrCreateWallet('Bank Account')
      return getOrCreateWallet(name)
    }

    const svcType    = txn.service_type
    const isBillWd   = svcType === 'Bill Pay + Withdrawal'
    const isCardWd   = svcType === 'Card Withdrawal'
    const isDMT      = svcType === 'Money Transfer (DMT)'
    const isAEPS     = svcType === 'AEPS'
    const isOnlyBill = svcType === 'Only Bill Payment'
    const settled_f    = parseFloat(txn.settled_amount) || parseFloat((amt - customer_charges).toFixed(2))
    const bill_amt_f   = parseFloat(txn.bill_amount) || 0
    const total_coll_f = parseFloat(txn.total_collected) || 0

    if (isCardWd || isAEPS) {
      const platWallet = await getOrCreateWallet(txn.platform)
      const mode       = txn.payment_mode || ''
      if (isSamePlatform(mode, txn.platform)) {
        if (platWallet) await ledgerEntry(platWallet, 'credit', profit, `Txn #${txn.id} (Edited) — ${svcType} — Commission ₹${profit} (Same Platform)`)
      } else {
        const sourceWallet = await resolveWallet(mode)
        if (sourceWallet) await ledgerEntry(sourceWallet, 'debit', settled_f, `Txn #${txn.id} (Edited) — ${svcType} — Paid ₹${settled_f} via ${mode}`)
        if (platWallet) await ledgerEntry(platWallet, 'credit', parseFloat((settled_f + profit).toFixed(2)), `Txn #${txn.id} (Edited) — ${svcType} — Settled ₹${settled_f} + Comm ₹${profit}`)
      }
    }
    if (isBillWd) {
      const platWallet = await getOrCreateWallet(txn.platform)
      const mode       = txn.received_mode || ''
      if (txn.bill_platform && bill_amt_f > 0) {
        const billWallet = await resolveWallet(txn.bill_platform)
        if (billWallet) await ledgerEntry(billWallet, 'debit', bill_amt_f, `Txn #${txn.id} (Edited) — Bill via ${txn.bill_platform} ₹${bill_amt_f}`)
      }
      const net_wd = parseFloat((amt - platform_charge).toFixed(2))
      if (platWallet) await ledgerEntry(platWallet, 'credit', net_wd, `Txn #${txn.id} (Edited) — Swipe ₹${amt} - fee ₹${platform_charge} = ₹${net_wd} to ${txn.platform}`)
      const collectWallet = await resolveWallet(mode)
      const sameAsPlat    = collectWallet && platWallet && collectWallet.id === platWallet.id
      if (collectWallet && total_coll_f > 0 && !sameAsPlat)
        await ledgerEntry(collectWallet, 'credit', total_coll_f, `Txn #${txn.id} (Edited) — Collected ₹${total_coll_f} via ${mode}`)
    }
    if (isDMT || isOnlyBill) {
      const platWallet = await resolveWallet(txn.platform)
      const mode       = txn.payment_mode || ''
      const platDebit  = parseFloat((settled_f + platform_charge).toFixed(2))
      if (platWallet) await ledgerEntry(platWallet, 'debit', platDebit, `Txn #${txn.id} (Edited) — ${svcType} — Sent ₹${settled_f} + Fee ₹${platform_charge}`)
      const sourceWallet = await resolveWallet(mode)
      if (sourceWallet) await ledgerEntry(sourceWallet, 'credit', settled_f, `Txn #${txn.id} (Edited) — ${svcType} — Received ₹${settled_f} via ${mode}`)
    }

    console.log('SUCCESS')
    await client.query('ROLLBACK') // Rollback to not actually save the test
  } catch(e) {
    console.error('ERROR:', e.message)
    await client.query('ROLLBACK')
  } finally {
    client.release()
  }
}
run().then(() => pool.end())
