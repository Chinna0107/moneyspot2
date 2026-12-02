const express                         = require('express')
const pool                            = require('../db')
const redis                           = require('../redis')
const axios                           = require('axios')
const { authMiddleware, requireRole } = require('../middleware/auth')
const { validateBranch }              = require('../utils/branchValidator')
const ExcelJS                        = require('exceljs')
const { jsPDF }                       = require('jspdf')
require('jspdf-autotable')
const { upload }                      = require('../utils/s3')
const router                          = express.Router()

// Ensure address column exists in customers table
pool.query('ALTER TABLE customers ADD COLUMN IF NOT EXISTS address TEXT')
  .catch(err => console.error('Error adding address column to customers:', err.message))

const invalidateCustomerCache = async () => {
  await redis.del('customers:all')
  await redis.del('customers:pending')
  await redis.del('customers:approved')
}

// ── All named routes MUST come before /:id ────────────────────

// Test route to verify export routes are working
router.get('/export/test', (req, res) => {
  console.log('Export test route hit!')
  res.json({ message: 'Export routes are working!', timestamp: new Date().toISOString() })
})

// ── PUBLIC ROUTES FOR SELF-REGISTRATION ────────────────────────

// Public: Get list of active branches for the registration dropdown
router.get('/public-branches', async (req, res) => {
  try {
    const cached = await redis.get('list:branches')
    if (cached) return res.json(JSON.parse(cached))

    const r = await pool.query('SELECT name FROM branches WHERE is_active=TRUE ORDER BY name ASC')
    const branches = r.rows.map(b => b.name)
    await redis.setex('list:branches', 3600, JSON.stringify(branches))
    res.json(branches)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Public: Check if a detail already exists
router.get('/check-exists', async (req, res) => {
  try {
    const { type, value } = req.query
    if (!['pan', 'aadhar', 'phone', 'email'].includes(type)) return res.status(400).json({ error: 'Invalid type' })
    if (!value) return res.json({ exists: false })

    const r = await pool.query(`SELECT id FROM customers WHERE ${type}=$1 AND status != 'rejected' LIMIT 1`, [value])
    res.json({ exists: r.rows.length > 0 })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Public: Self-register customer (Step 5)
router.post('/self-register', upload.fields([
  { name: 'aadhar_img', maxCount: 1 },
  { name: 'pan_img', maxCount: 1 },
  { name: 'card_front_img', maxCount: 1 }
]), async (req, res) => {
  try {
    const { name, email, phone, pan, aadhar, branch, source, referral_name, referral_phone } = req.body
    
    // Check if email already registered
    const emailCheck = await pool.query("SELECT id FROM customers WHERE email=$1 AND status != 'rejected'", [email])
    if (emailCheck.rows.length > 0) {
      return res.status(409).json({ error: 'This email is already registered with another customer' })
    }

    // Get uploaded file URLs
    const aadhar_url = req.files?.aadhar_img?.[0]?.path || ''
    const pan_url = req.files?.pan_img?.[0]?.path || ''
    const card_url = req.files?.card_front_img?.[0]?.path || ''

    const { profile_image_url, aadhar_linked_mobile, dob, father_name, cibil_score, account_number, ifsc_code, pan_verified, aadhar_verified, bank_verified, address } = req.body;

    const r = await pool.query(
      `INSERT INTO customers 
        (name, email, phone, pan, aadhar, aadhar_img_url, pan_img_url, card_front_img_url, branch, source, referral_name, referral_phone, status, added_by, profile_image_url, aadhar_linked_mobile, dob, father_name, cibil_score, acc_number, account_number, ifsc_code, pan_verified, aadhar_verified, bank_verified, address) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'pending', NULL, $13, $14, $15, $16, $17, $18, $18, $19, $20, $21, $22, $23) 
       RETURNING *`,
      [name, email, phone, pan, aadhar, aadhar_url, pan_url, card_url, branch, source, referral_name, referral_phone, profile_image_url || null, aadhar_linked_mobile || null, dob || null, father_name || null, cibil_score || null, account_number || null, ifsc_code || null, pan_verified === 'true' || pan_verified === true, aadhar_verified === 'true' || aadhar_verified === true, bank_verified === 'true' || bank_verified === true, address || null]
    )

    await invalidateCustomerCache()

    // Send the KYC Submission Confirmation SMS via MSG91 Flow API
    const authKey = process.env.MSG91_AUTH_KEY;
    const kycTemplateId = process.env.MSG91_TEMPLATE_KYC_SUBMITTED;
    
    if (authKey && kycTemplateId) {
      try {
        const formattedPhone = phone.startsWith('91') && phone.length === 12 ? phone : (phone.length === 10 ? `91${phone}` : phone);
        console.log(`[MSG91] Sending KYC Confirmation SMS to ${formattedPhone}`);
        
        await axios.post('https://control.msg91.com/api/v5/flow/', {
          template_id: kycTemplateId,
          short_url: "0",
          recipients: [{ mobiles: formattedPhone }]
        }, {
          headers: {
            'authkey': authKey,
            'Content-Type': 'application/json'
          }
        });
      } catch (smsErr) {
        console.error('Failed to send KYC confirmation SMS:', smsErr.response?.data || smsErr.message);
        // We don't throw error here to ensure registration succeeds even if SMS fails
      }
    } else {
      console.log('[MSG91 STUB] Skipping KYC Confirmation SMS because MSG91_TEMPLATE_KYC_SUBMITTED is not set in .env');
    }

    res.status(201).json({ message: 'Registration submitted successfully. Waiting for branch admin approval.', customer: r.rows[0] })
  } catch (err) {
    console.error('Self-register error:', err)
    res.status(500).json({ error: err.message })
  }
})

// Employee: get their own submitted customers
router.get('/my', authMiddleware, requireRole('is_employee'), async (req, res) => {
  try {
    const key = `customers:my:${req.user.id}`
    const hit = await redis.get(key)
    if (hit) return res.json(JSON.parse(hit))

    // Use a single JOIN-based aggregation instead of correlated subqueries per row
    const r = await pool.query(
      `SELECT c.*,
              u.name  AS reviewed_by_name,
              au.name AS added_by_name,
              COALESCE(t.total_amount, 0)   AS total_amount,
              COALESCE(t.txn_count, 0)      AS txn_count,
              t.services_used,
              t.last_txn_date,
              t.second_last_txn_date
       FROM customers c
       LEFT JOIN users u  ON c.reviewed_by = u.id
       LEFT JOIN users au ON c.added_by    = au.id
       LEFT JOIN (
         SELECT customer_id,
                SUM(amount)                                          AS total_amount,
                COUNT(*)                                             AS txn_count,
                array_remove(array_agg(DISTINCT service_type), NULL) AS services_used,
                MAX(created_at)                                      AS last_txn_date,
                (array_agg(created_at ORDER BY created_at DESC))[2]  AS second_last_txn_date
         FROM transactions
         GROUP BY customer_id
       ) t ON t.customer_id = c.id
       WHERE c.added_by = $1
       ORDER BY c.created_at DESC`,
      [req.user.id]
    )
    await redis.setex(key, 120, JSON.stringify(r.rows))
    res.json(r.rows)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Employee / Admin / Superadmin: search all approved customers
router.get('/approved', authMiddleware, requireRole('is_employee', 'is_admin', 'is_superadmin'), async (req, res) => {
  try {
    const { search } = req.query
    if (search && search.length >= 2) {
      const q = `%${search}%`
      const r = await pool.query(
        `SELECT c.id, c.name, c.phone, c.pan, c.aadhar, c.branch, c.status, c.tag, c.created_at,
                added_user.name AS added_by_name
         FROM customers c
         LEFT JOIN users added_user ON c.added_by = added_user.id
         WHERE c.status = 'approved'
           AND (c.name ILIKE $1 OR c.phone ILIKE $1 OR c.pan ILIKE $1)
         ORDER BY c.name ASC LIMIT 50`,
        [q]
      )
      return res.json(r.rows)
    }
    const cached = await redis.get('customers:approved')
    if (cached) return res.json(JSON.parse(cached))
    const r = await pool.query(
      `SELECT c.id, c.name, c.phone, c.pan, c.aadhar, c.branch, c.status, c.tag, c.created_at,
              added_user.name AS added_by_name
       FROM customers c
       LEFT JOIN users added_user ON c.added_by = added_user.id
       WHERE c.status = 'approved'
       ORDER BY c.name ASC LIMIT 500`
    )
    await redis.setex('customers:approved', 300, JSON.stringify(r.rows))
    res.json(r.rows)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Admin / Superadmin: get unverified customers (Now focusing on missing dob, ifsc_code, father_name)
router.get('/unverified', authMiddleware, requireRole('is_admin', 'is_superadmin'), async (req, res) => {
  try {
    const { filter } = req.query; // 'dob', 'ifsc', 'father_name', or empty
    let baseWhere = `(c.status = 'approved' OR c.status = 'pending') AND (c.dob IS NULL OR c.ifsc_code IS NULL OR c.father_name IS NULL OR c.dob = '' OR c.ifsc_code = '' OR c.father_name = '')`
    let queryParams = [];

    if (!req.user.is_superadmin) {
      const br = await pool.query('SELECT branch FROM users WHERE id=$1', [req.user.id]);
      const branch = br.rows[0]?.branch;
      if (branch) {
        queryParams.push(branch);
        baseWhere += ` AND c.branch = $${queryParams.length}`;
      }
    }

    // Get counts
    const countQuery = `
      SELECT 
        COUNT(*) as total_unverified,
        COUNT(*) FILTER (WHERE c.dob IS NULL OR c.dob = '') as missing_dob,
        COUNT(*) FILTER (WHERE c.ifsc_code IS NULL OR c.ifsc_code = '') as missing_ifsc,
        COUNT(*) FILTER (WHERE c.father_name IS NULL OR c.father_name = '') as missing_father_name
      FROM customers c
      WHERE ${baseWhere}
    `;
    const countResult = await pool.query(countQuery, queryParams);
    
    // Get list
    let listWhere = baseWhere;
    if (filter === 'dob') listWhere += ` AND (c.dob IS NULL OR c.dob = '')`;
    if (filter === 'ifsc') listWhere += ` AND (c.ifsc_code IS NULL OR c.ifsc_code = '')`;
    if (filter === 'father_name') listWhere += ` AND (c.father_name IS NULL OR c.father_name = '')`;

    const listQuery = `
      SELECT c.id, c.name, c.phone, c.pan, c.email, c.branch, c.status, 
             c.pan_verified, c.aadhar_verified, c.bank_verified, c.created_at,
             c.aadhar, c.acc_number, c.ifsc_code, c.dob, c.father_name
      FROM customers c
      WHERE ${listWhere}
      ORDER BY c.created_at DESC
    `;
    const listResult = await pool.query(listQuery, queryParams);

    res.json({
      counts: countResult.rows[0],
      customers: listResult.rows
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: get all pending customer requests
router.get('/pending', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  try {
    let query = `SELECT c.*, u.name AS added_by_name
       FROM customers c
       LEFT JOIN users u ON c.added_by = u.id
       WHERE c.status = 'pending'`
    const params = []
    if (!req.user.is_superadmin) {
      const br = await pool.query('SELECT branch FROM users WHERE id=$1', [req.user.id])
      const branch = br.rows[0]?.branch
      if (branch) {
        params.push(branch)
        query += ` AND c.branch=$${params.length}`
      }
    }
    query += ` ORDER BY c.created_at DESC`
    const r = await pool.query(query, params)
    await redis.setex('customers:pending', 30, JSON.stringify(r.rows))
    res.json(r.rows)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Admin: get all customers
router.get('/all', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  try {
    console.log('\n=== CUSTOMERS/ALL REQUEST ===')
    console.log('User ID:', req.user.id)
    console.log('User Name:', req.user.name)
    console.log('User Email:', req.user.email)
    console.log('is_superadmin:', req.user.is_superadmin)
    console.log('is_admin:', req.user.is_admin)
    console.log('Branch from token:', req.user.branch)
    
    let query = `SELECT c.*, u.name AS added_by_name, rv.name AS reviewed_by_name,
       (SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE customer_id = c.id) as total_amount,
       (SELECT COUNT(*) FROM transactions WHERE customer_id = c.id) as txn_count,
       (SELECT array_remove(array_agg(DISTINCT service_type), NULL) FROM transactions WHERE customer_id = c.id) as services_used,
       (SELECT created_at FROM transactions WHERE customer_id = c.id ORDER BY created_at DESC LIMIT 1) as last_txn_date
       FROM customers c
       LEFT JOIN users u  ON c.added_by   = u.id
       LEFT JOIN users rv ON c.reviewed_by = rv.id`
    const params = []
    
    if (!req.user.is_superadmin) {
      console.log('User is NOT superadmin - applying branch filter')
      const br = await pool.query('SELECT branch FROM users WHERE id=$1', [req.user.id])
      const branch = br.rows[0]?.branch
      console.log('Branch from database:', branch)
      
      if (branch) {
        params.push(branch)
        query += ` WHERE c.branch=$${params.length}`
        console.log('SQL Filter Applied: WHERE c.branch =', branch)
      } else {
        console.log('WARNING: No branch found for user!')
      }
    } else {
      console.log('User IS superadmin - NO branch filter applied')
    }
    
    query += ` ORDER BY c.created_at DESC`
    console.log('Final SQL:', query)
    console.log('SQL Params:', params)
    
    const r = await pool.query(query, params)
    console.log('Customers returned:', r.rows.length)
    r.rows.forEach(c => console.log(`  - ${c.name} (${c.branch})`))
    console.log('=== END REQUEST ===\n')
    
    const cacheKey = req.user.is_superadmin ? 'customers:all' : `customers:all:${req.user.branch}`
    await redis.setex(cacheKey, 60, JSON.stringify(r.rows))
    res.json(r.rows)
  } catch (err) { 
    console.error('ERROR in /customers/all:', err.message)
    res.status(500).json({ error: err.message }) 
  }
})

// Superadmin: all customers with branch filter + stats
router.get('/superadmin/all', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const { branch, status, search } = req.query
    let where = 'WHERE 1=1'
    const params = []
    if (branch) { params.push(branch); where += ` AND c.branch=$${params.length}` }
    if (status) { params.push(status); where += ` AND c.status=$${params.length}` }
    if (search) {
      params.push(`%${search}%`)
      where += ` AND (c.name ILIKE $${params.length} OR c.phone ILIKE $${params.length} OR c.pan ILIKE $${params.length} OR c.email ILIKE $${params.length})`
    }
    const [customersR, statsR, branchStatsR] = await Promise.all([
      pool.query(`
        SELECT c.*, u.name AS added_by_name, rv.name AS reviewed_by_name,
          COUNT(t.id) AS txn_count,
          COALESCE(SUM(t.amount),0) AS total_amount,
          MAX(t.created_at) AS last_txn_date,
          array_remove(array_agg(DISTINCT t.service_type), NULL) AS services_used
        FROM customers c
        LEFT JOIN users u  ON c.added_by   = u.id
        LEFT JOIN users rv ON c.reviewed_by = rv.id
        LEFT JOIN transactions t ON t.customer_id = c.id
        ${where}
        GROUP BY c.id, u.name, rv.name
        ORDER BY c.created_at DESC`, params),
      pool.query(`
        SELECT
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE status='approved') AS approved,
          COUNT(*) FILTER (WHERE status='pending')  AS pending,
          COUNT(*) FILTER (WHERE status='rejected') AS rejected
        FROM customers c ${where}`, params),
      pool.query(`
        SELECT c.branch,
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE c.status='approved') AS approved,
          COUNT(*) FILTER (WHERE c.status='pending')  AS pending
        FROM customers c
        LEFT JOIN users u ON c.added_by = u.id
        GROUP BY c.branch ORDER BY total DESC`),
    ])
    res.json({
      customers:    customersR.rows,
      stats:        statsR.rows[0],
      branchStats:  branchStatsR.rows,
    })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Superadmin: export customers to Excel (with better error handling)
router.get('/export/excel', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  console.log('\n=== EXCEL EXPORT REQUEST ===')
  console.log('Headers:', req.headers)
  console.log('Query params:', req.query)
  console.log('User:', req.user)
  
  try {
    const { branch, status, search } = req.query
    let where = 'WHERE 1=1'
    const params = []
    if (branch) { params.push(branch); where += ` AND c.branch=$${params.length}` }
    if (status) { params.push(status); where += ` AND c.status=$${params.length}` }
    if (search) {
      params.push(`%${search}%`)
      where += ` AND (c.name ILIKE $${params.length} OR c.phone ILIKE $${params.length} OR c.pan ILIKE $${params.length} OR c.email ILIKE $${params.length})`
    }

    console.log('SQL WHERE clause:', where)
    console.log('SQL params:', params)

    const customersR = await pool.query(`
      SELECT c.*, u.name AS added_by_name, rv.name AS reviewed_by_name,
        COUNT(t.id) AS txn_count,
        COALESCE(SUM(t.amount),0) AS total_amount,
        array_remove(array_agg(DISTINCT t.service_type), NULL) AS services_used
      FROM customers c
      LEFT JOIN users u  ON c.added_by   = u.id
      LEFT JOIN users rv ON c.reviewed_by = rv.id
      LEFT JOIN transactions t ON t.customer_id = c.id
      ${where}
      GROUP BY c.id, u.name, rv.name
      ORDER BY c.created_at DESC`, params)

    console.log(`Found ${customersR.rows.length} customers for export`)

    const workbook = new ExcelJS.Workbook()
    const worksheet = workbook.addWorksheet('Customers')

    // Add headers
    worksheet.columns = [
      { header: 'ID', key: 'id', width: 10 },
      { header: 'Name', key: 'name', width: 20 },
      { header: 'Email', key: 'email', width: 25 },
      { header: 'Phone', key: 'phone', width: 15 },
      { header: 'PAN', key: 'pan', width: 15 },
      { header: 'Aadhar', key: 'aadhar', width: 15 },
      { header: 'Account Number', key: 'acc_number', width: 20 },
      { header: 'Branch', key: 'branch', width: 15 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'Tag', key: 'tag', width: 12 },
      { header: 'Added By', key: 'added_by_name', width: 20 },
      { header: 'Reviewed By', key: 'reviewed_by_name', width: 20 },
      { header: 'Transaction Count', key: 'txn_count', width: 18 },
      { header: 'Total Amount', key: 'total_amount', width: 15 },
      { header: 'Created At', key: 'created_at', width: 20 },
      { header: 'Referral Name', key: 'referral_name', width: 20 },
      { header: 'Referral Phone', key: 'referral_phone', width: 15 }
    ]

    // Add data
    customersR.rows.forEach(customer => {
      worksheet.addRow({
        ...customer,
        created_at: new Date(customer.created_at).toLocaleString('en-IN'),
        total_amount: parseFloat(customer.total_amount || 0)
      })
    })

    // Style the header
    worksheet.getRow(1).font = { bold: true }
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE0E0E0' }
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', `attachment; filename=customers_${new Date().toISOString().split('T')[0]}.xlsx`)
    
    console.log('Writing Excel file...')
    await workbook.xlsx.write(res)
    res.end()
    console.log('✅ Excel export completed successfully')
  } catch (err) { 
    console.error('❌ Excel export error:', err)
    res.status(500).json({ error: err.message }) 
  }
})

// Superadmin: export customers to PDF
router.get('/export/pdf', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    console.log('PDF export requested with params:', req.query)
    const { branch, status, search } = req.query
    let where = 'WHERE 1=1'
    const params = []
    if (branch) { params.push(branch); where += ` AND c.branch=$${params.length}` }
    if (status) { params.push(status); where += ` AND c.status=$${params.length}` }
    if (search) {
      params.push(`%${search}%`)
      where += ` AND (c.name ILIKE $${params.length} OR c.phone ILIKE $${params.length} OR c.pan ILIKE $${params.length} OR c.email ILIKE $${params.length})`
    }

    const customersR = await pool.query(`
      SELECT c.*, u.name AS added_by_name, rv.name AS reviewed_by_name,
        COUNT(t.id) AS txn_count,
        COALESCE(SUM(t.amount),0) AS total_amount,
        array_remove(array_agg(DISTINCT t.service_type), NULL) AS services_used
      FROM customers c
      LEFT JOIN users u  ON c.added_by   = u.id
      LEFT JOIN users rv ON c.reviewed_by = rv.id
      LEFT JOIN transactions t ON t.customer_id = c.id
      ${where}
      GROUP BY c.id, u.name, rv.name
      ORDER BY c.created_at DESC`, params)

    console.log(`Found ${customersR.rows.length} customers for PDF export`)

    const doc = new jsPDF('l', 'mm', 'a4') // landscape orientation
    
    // Add title
    doc.setFontSize(16)
    doc.text('Customer Report', 14, 15)
    doc.setFontSize(10)
    doc.text(`Generated on: ${new Date().toLocaleString('en-IN')}`, 14, 25)
    
    // Add filters info
    let filterText = 'Filters: '
    if (branch) filterText += `Branch: ${branch} `
    if (status) filterText += `Status: ${status} `
    if (search) filterText += `Search: ${search} `
    if (filterText === 'Filters: ') filterText += 'None'
    doc.text(filterText, 14, 32)

    // Prepare table data
    const tableData = customersR.rows.map(customer => [
      customer.id,
      customer.name || '',
      customer.phone || '',
      customer.pan || '',
      customer.branch || '',
      customer.status || '',
      customer.added_by_name || '',
      parseInt(customer.txn_count || 0),
      parseFloat(customer.total_amount || 0).toFixed(2),
      new Date(customer.created_at).toLocaleDateString('en-IN')
    ])

    // Add table
    doc.autoTable({
      head: [['ID', 'Name', 'Phone', 'PAN', 'Branch', 'Status', 'Added By', 'Txns', 'Amount', 'Created']],
      body: tableData,
      startY: 40,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [200, 200, 200] },
      margin: { top: 40 }
    })

    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename=customers_${new Date().toISOString().split('T')[0]}.pdf`)
    
    const pdfBuffer = Buffer.from(doc.output('arraybuffer'))
    res.send(pdfBuffer)
    console.log('PDF export completed successfully')
  } catch (err) { 
    console.error('PDF export error:', err)
    res.status(500).json({ error: err.message }) 
  }
})

// Admin: update customer details
router.patch('/:id/update', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  const { name, email, phone, pan, aadhar, acc_number, source, referral_name, referral_phone, address } = req.body
  
  // Individual field validation with specific error messages
  if (!name?.trim()) {
    return res.status(400).json({ error: 'Name is required' })
  }
  if (!email?.trim()) {
    return res.status(400).json({ error: 'Email is required' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: 'Please enter a valid email address' })
  }
  if (!phone?.trim()) {
    return res.status(400).json({ error: 'Phone is required' })
  }
  if (!/^\d{10}$/.test(phone.trim())) {
    return res.status(400).json({ error: 'Phone must be exactly 10 digits' })
  }
  if (!pan?.trim()) {
    return res.status(400).json({ error: 'PAN is required' })
  }
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan.trim().toUpperCase())) {
    return res.status(400).json({ error: 'PAN must be in format ABCDE1234F' })
  }
  if (aadhar?.trim() && !/^\d{12}$/.test(aadhar.trim())) {
    return res.status(400).json({ error: 'Aadhar must be exactly 12 digits' })
  }
  if (referral_phone?.trim() && !/^\d{10}$/.test(referral_phone.trim())) {
    return res.status(400).json({ error: 'Referral phone must be exactly 10 digits' })
  }
  
  try {
    const r = await pool.query(
      `UPDATE customers
       SET name=$1, email=$2, phone=$3, pan=$4, aadhar=$5, acc_number=$6, source=$7, referral_name=$8, referral_phone=$9, address=COALESCE($10, address)
       WHERE id=$11
       RETURNING id, name, email, phone, pan, aadhar, acc_number, source, referral_name, referral_phone, address`,
      [name.trim(), email.trim(), phone.trim(), pan.trim().toUpperCase(),
       aadhar?.trim() || null, acc_number?.trim() || null, source?.trim() || null, referral_name?.trim() || null, referral_phone?.trim() || null, address?.trim() || null, req.params.id]
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Customer not found' })
    await invalidateCustomerCache()
    res.json({ message: 'Customer updated successfully', customer: r.rows[0] })
  } catch (err) {
    if (err.code === '23505') {
      // Check if it's email or other unique constraint
      if (err.constraint && err.constraint.includes('email')) {
        return res.status(409).json({ error: 'This email is already registered with another customer' })
      }
      return res.status(409).json({ error: 'A customer with this information already exists' })
    }
    res.status(500).json({ error: err.message })
  }
})

// Admin: update customer images only
router.patch('/:id/images', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  const { aadhar_img_url, pan_img_url, card_front_img_url } = req.body
  try {
    const r = await pool.query(
      `UPDATE customers
       SET aadhar_img_url     = COALESCE($1, aadhar_img_url),
           pan_img_url        = COALESCE($2, pan_img_url),
           card_front_img_url = COALESCE($3, card_front_img_url)
       WHERE id=$4
       RETURNING id, aadhar_img_url, pan_img_url, card_front_img_url`,
      [aadhar_img_url?.trim() || null, pan_img_url?.trim() || null, card_front_img_url?.trim() || null, req.params.id]
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Customer not found' })
    await invalidateCustomerCache()
    res.json({ message: 'Images updated', customer: r.rows[0] })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Admin: reverify customer details (pan, aadhar, bank, email, phone) and optionally update images
router.put('/:id/reverify', authMiddleware, requireRole('is_admin', 'is_superadmin', 'is_employee'), upload.fields([
  { name: 'aadhar_img', maxCount: 1 },
  { name: 'pan_img', maxCount: 1 },
  { name: 'card_front_img', maxCount: 1 },
  { name: 'profile_image', maxCount: 1 }
]), async (req, res) => {
  try {
    const { 
      pan_verified, aadhar_verified, bank_verified, 
      phone, email, pan, aadhar, acc_number, ifsc_code,
      dob, father_name, care_of, address
    } = req.body;
    
    // Get uploaded file URLs if they exist
    const aadhar_url = req.files?.aadhar_img?.[0]?.path || null;
    const pan_url = req.files?.pan_img?.[0]?.path || null;
    const card_url = req.files?.card_front_img?.[0]?.path || null;
    const profile_url = req.files?.profile_image?.[0]?.path || null;

    const r = await pool.query(
      `UPDATE customers
       SET 
         pan_verified = COALESCE($1, pan_verified),
         aadhar_verified = COALESCE($2, aadhar_verified),
         bank_verified = COALESCE($3, bank_verified),
         phone = COALESCE($4, phone),
         email = COALESCE($5, email),
         pan = COALESCE($6, pan),
         aadhar = COALESCE($7, aadhar),
         acc_number = COALESCE($8, acc_number),
         ifsc_code = COALESCE($9, ifsc_code),
         aadhar_img_url = COALESCE($10, aadhar_img_url),
         pan_img_url = COALESCE($11, pan_img_url),
         card_front_img_url = COALESCE($12, card_front_img_url),
         profile_image_url = COALESCE($13, profile_image_url),
         dob = COALESCE($16, dob),
         father_name = COALESCE($17, father_name),
         care_of = COALESCE($18, care_of),
         address = COALESCE($19, address),
         reviewed_by = COALESCE($15, reviewed_by),
         reviewed_at = NOW()
       WHERE id=$14
       RETURNING id, name, pan_verified, aadhar_verified, bank_verified, dob, father_name, care_of, address`,
      [
        pan_verified === 'true' || pan_verified === true ? true : (pan_verified === 'false' || pan_verified === false ? false : null),
        aadhar_verified === 'true' || aadhar_verified === true ? true : (aadhar_verified === 'false' || aadhar_verified === false ? false : null),
        bank_verified === 'true' || bank_verified === true ? true : (bank_verified === 'false' || bank_verified === false ? false : null),
        phone?.trim() || null,
        email?.trim() || null,
        pan?.trim()?.toUpperCase() || null,
        aadhar?.trim() || null,
        acc_number?.trim() || null,
        ifsc_code?.trim() || null,
        aadhar_url,
        pan_url,
        card_url,
        profile_url,
        req.params.id,
        req.user?.id || null,
        dob?.trim() || null,
        father_name?.trim() || care_of?.trim() || null,
        care_of?.trim() || father_name?.trim() || null,
        address?.trim() || null
      ]
    );

    if (!r.rows.length) return res.status(404).json({ error: 'Customer not found' });
    await invalidateCustomerCache();
    res.json({ message: 'Customer reverified successfully', customer: r.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      if (err.constraint && err.constraint.includes('email')) {
        return res.status(409).json({ error: 'This email is already registered with another customer' });
      }
      return res.status(409).json({ error: 'A customer with this information already exists' });
    }
    res.status(500).json({ error: err.message });
  }
})

// Admin: approve customer
router.patch('/:id/approve', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  try {
    const r = await pool.query(
      `UPDATE customers SET status='approved', reviewed_by=$1, reviewed_at=NOW()
       WHERE id=$2 AND status='pending' RETURNING id, name, email, phone, status`,
      [req.user.id, req.params.id]
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Request not found or already reviewed' })
    await invalidateCustomerCache()

    // Send KYC Approved SMS via MSG91
    const authKey = process.env.MSG91_AUTH_KEY;
    const approvedTemplateId = process.env.MSG91_TEMPLATE_KYC_APPROVED;
    const phone = r.rows[0].phone;
    
    if (authKey && approvedTemplateId && phone) {
      try {
        const formattedPhone = phone.startsWith('91') && phone.length === 12 ? phone : (phone.length === 10 ? `91${phone}` : phone);
        console.log(`[MSG91] Sending KYC Approved SMS to ${formattedPhone}`);
        
        await axios.post('https://control.msg91.com/api/v5/flow/', {
          template_id: approvedTemplateId,
          short_url: "0",
          recipients: [{ 
            mobiles: formattedPhone,
            url: "https://moneyspotfintech.com/login/customer" // Template variable ##url##
          }]
        }, { headers: { 'authkey': authKey, 'Content-Type': 'application/json' } });
      } catch (smsErr) {
        console.error('Failed to send KYC Approved SMS:', smsErr.response?.data || smsErr.message);
      }
    }

    res.json({ message: 'Customer approved', customer: r.rows[0] })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Admin: reject customer
router.patch('/:id/reject', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  try {
    const r = await pool.query(
      `UPDATE customers SET status='rejected', reviewed_by=$1, reviewed_at=NOW()
       WHERE id=$2 AND status='pending' RETURNING id, name, email, phone, status`,
      [req.user.id, req.params.id]
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Request not found or already reviewed' })
    await invalidateCustomerCache()

    // Send KYC Rejected (Resubmission Required) SMS via MSG91
    const authKey = process.env.MSG91_AUTH_KEY;
    const rejectTemplateId = process.env.MSG91_TEMPLATE_KYC_RESUBMISSION;
    const phone = r.rows[0].phone;
    
    if (authKey && rejectTemplateId && phone) {
      try {
        const formattedPhone = phone.startsWith('91') && phone.length === 12 ? phone : (phone.length === 10 ? `91${phone}` : phone);
        console.log(`[MSG91] Sending KYC Rejected SMS to ${formattedPhone}`);
        
        await axios.post('https://control.msg91.com/api/v5/flow/', {
          template_id: rejectTemplateId,
          short_url: "0",
          recipients: [{ mobiles: formattedPhone }]
        }, { headers: { 'authkey': authKey, 'Content-Type': 'application/json' } });
      } catch (smsErr) {
        console.error('Failed to send KYC Rejected SMS:', smsErr.response?.data || smsErr.message);
      }
    }

    res.json({ message: 'Customer rejected', customer: r.rows[0] })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Superadmin: set/clear customer tag
router.patch('/:id/tag', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  const { tag } = req.body  // e.g. 'fraud', 'blacklisted', 'vip', or null to clear
  try {
    const r = await pool.query(
      `UPDATE customers SET tag=$1 WHERE id=$2 RETURNING id, name, tag`,
      [tag || null, req.params.id]
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Customer not found' })
    await invalidateCustomerCache()
    res.json({ message: tag ? `Tag '${tag}' applied` : 'Tag cleared', customer: r.rows[0] })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Admin: award coins to customer based on transaction amount (50,000 = 500 coins)
router.post('/:id/award-coins', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  const { amount, txn_id } = req.body
  if (!amount || parseFloat(amount) <= 0) return res.status(400).json({ error: 'Valid amount required' })
  const amt    = parseFloat(amount)
  const coins  = Math.floor((amt / 50000) * 500)
  if (coins <= 0) return res.json({ message: 'No coins awarded (minimum ₹50,000 transaction)', coins: 0 })
  try {
    const r = await pool.query(
      `UPDATE customers SET coins = coins + $1 WHERE id=$2 RETURNING id, name, coins`,
      [coins, req.params.id]
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Customer not found' })
    await invalidateCustomerCache()
    res.json({ message: `Awarded ${coins} coins for ₹${amt.toLocaleString('en-IN')} transaction`, coins, customer: r.rows[0] })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Admin: manually set customer coins
router.patch('/:id/coins', authMiddleware, requireRole('is_admin', 'is_employee'), async (req, res) => {
  const { coins, action = 'set' } = req.body  // action: 'set' | 'add' | 'deduct'
  if (coins == null || parseInt(coins) < 0) return res.status(400).json({ error: 'Valid coins value required' })
  try {
    const update = action === 'add'
      ? `UPDATE customers SET coins = coins + $1 WHERE id=$2 RETURNING id, name, coins`
      : action === 'deduct'
      ? `UPDATE customers SET coins = GREATEST(0, coins - $1) WHERE id=$2 RETURNING id, name, coins`
      : `UPDATE customers SET coins = $1 WHERE id=$2 RETURNING id, name, coins`
    const r = await pool.query(update, [parseInt(coins), req.params.id])
    if (!r.rows.length) return res.status(404).json({ error: 'Customer not found' })
    await invalidateCustomerCache()
    res.json({ message: 'Coins updated', customer: r.rows[0] })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Get single customer by id

// Get Customer Reminders (35 days or more)
router.get('/reminders', authMiddleware, async (req, res) => {
  try {
    let branchFilter = ''
    let queryParams = []
    
    const days = parseInt(req.query.days) || 35
    const exact = req.query.exact === 'false' ? false : true
    const operator = exact ? '=' : '>='
    
    queryParams.push(days)

    if (!req.user.is_superadmin && req.user.branch) {
      branchFilter = 'AND c.branch = $2'
      queryParams.push(req.user.branch)
    }

    const query = `
      SELECT c.id, c.name, c.phone, c.email, c.branch, COALESCE(MAX(t.created_at), c.created_at) as last_visited, COALESCE(SUM(t.amount), 0) as total_amount, array_remove(array_agg(DISTINCT t.service_type), NULL) as services_used
      FROM customers c
      LEFT JOIN transactions t ON c.id = t.customer_id
      WHERE c.status = 'approved' ${branchFilter}
      GROUP BY c.id
      HAVING CURRENT_DATE - DATE(COALESCE(MAX(t.created_at), c.created_at)) ${operator} $1
      ORDER BY last_visited ASC
    `
    const r = await pool.query(query, queryParams)
    res.json(r.rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/:id', authMiddleware, async (req, res) => {
  try {
    let query = `
      SELECT c.*,
             COALESCE(
               added_user.name,
               (SELECT u.name FROM transactions t JOIN users u ON t.employee_id = u.id WHERE t.customer_id = c.id ORDER BY t.created_at ASC LIMIT 1),
               (SELECT u.name FROM users u WHERE u.branch = c.branch AND u.is_employee = true ORDER BY u.id ASC LIMIT 1),
               rv.name
             ) AS added_by_name,
             added_user.email AS added_by_email,
             rv.name AS reviewed_by_name
      FROM customers c
      LEFT JOIN users added_user ON c.added_by = added_user.id
      LEFT JOIN users rv ON c.reviewed_by = rv.id
      WHERE c.id = $1`
    const params = [req.params.id]
    if (req.user.is_employee && !req.user.is_admin && !req.user.is_superadmin) {
      query += ` AND c.status = 'approved'`
    }
    const r = await pool.query(query, params)
    if (!r.rows.length) return res.status(404).json({ error: 'Customer not found or access denied' })
    res.json(r.rows[0])
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// Employee: create customer directly
router.post('/', authMiddleware, requireRole('is_employee'), async (req, res) => {
  const { name, email, phone, pan, aadhar, acc_number, branch, source, referral_name, referral_phone } = req.body
  
  // Individual field validation
  if (!name?.trim()) {
    return res.status(400).json({ error: 'Name is required' })
  }
  if (!email?.trim()) {
    return res.status(400).json({ error: 'Email is required' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: 'Please enter a valid email address' })
  }
  if (!phone?.trim()) {
    return res.status(400).json({ error: 'Phone is required' })
  }
  if (!/^\d{10}$/.test(phone.trim())) {
    return res.status(400).json({ error: 'Phone must be exactly 10 digits' })
  }
  if (!pan?.trim()) {
    return res.status(400).json({ error: 'PAN is required' })
  }
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan.trim().toUpperCase())) {
    return res.status(400).json({ error: 'PAN must be in format ABCDE1234F' })
  }
  if (referral_phone?.trim() && !/^\d{10}$/.test(referral_phone.trim())) {
    return res.status(400).json({ error: 'Referral phone must be exactly 10 digits' })
  }
  
  const customerBranch = branch?.trim() || req.user.branch || 'Kadapa Main'
  try {
    const validatedBranch = await validateBranch(customerBranch)
    const r = await pool.query(
      `INSERT INTO customers (name, email, phone, pan, aadhar, acc_number, added_by, branch, source, referral_name, referral_phone, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, NOW())
       RETURNING id, name, email, phone, pan, status, created_at`,
      [name.trim(), email.trim(), phone.trim(), pan.trim().toUpperCase(),
       aadhar?.trim() || null, acc_number?.trim() || null, req.user.id, validatedBranch,
       source?.trim() || null, referral_name?.trim() || null, referral_phone?.trim() || null]
    )
    await invalidateCustomerCache()
    res.status(201).json({ message: 'Customer added successfully', customer: r.rows[0], id: r.rows[0].id })
  } catch (err) {
    if (err.code === '23505') {
      if (err.constraint && err.constraint.includes('email')) {
        return res.status(409).json({ error: 'This email is already registered with another customer' })
      }
      return res.status(409).json({ error: 'A customer with this information already exists' })
    }
    res.status(500).json({ error: err.message })
  }
})

// Employee: submit customer request for approval
router.post('/request', authMiddleware, requireRole('is_employee'), async (req, res) => {
  const { name, email, phone, pan, aadhar, acc_number, aadhar_img_url, pan_img_url, card_front_img_url, branch, source, referral_name, referral_phone } = req.body
  
  // Individual field validation
  if (!name?.trim()) {
    return res.status(400).json({ error: 'Name is required' })
  }
  if (!email?.trim()) {
    return res.status(400).json({ error: 'Email is required' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ error: 'Please enter a valid email address' })
  }
  if (!phone?.trim()) {
    return res.status(400).json({ error: 'Phone is required' })
  }
  if (!/^\d{10}$/.test(phone.trim())) {
    return res.status(400).json({ error: 'Phone must be exactly 10 digits' })
  }
  if (!pan?.trim()) {
    return res.status(400).json({ error: 'PAN is required' })
  }
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan.trim().toUpperCase())) {
    return res.status(400).json({ error: 'PAN must be in format ABCDE1234F' })
  }
  if (!aadhar?.trim()) {
    return res.status(400).json({ error: 'Aadhar is required' })
  }
  if (!/^\d{12}$/.test(aadhar.trim())) {
    return res.status(400).json({ error: 'Aadhar must be exactly 12 digits' })
  }
  if (!acc_number?.trim()) {
    return res.status(400).json({ error: 'Account number is required' })
  }
  if (!branch?.trim()) {
    return res.status(400).json({ error: 'Branch is required' })
  }
  if (referral_phone?.trim() && !/^\d{10}$/.test(referral_phone.trim())) {
    return res.status(400).json({ error: 'Referral phone must be exactly 10 digits' })
  }
  
  try {
    const { profile_image_url, aadhar_linked_mobile, dob, father_name, cibil_score, account_number, ifsc_code, pan_verified, aadhar_verified, bank_verified, address } = req.body;
    const validatedBranch = await validateBranch(branch.trim())
    const r = await pool.query(
      `INSERT INTO customers (name, email, phone, pan, aadhar, acc_number, account_number, ifsc_code, pan_verified, aadhar_verified, bank_verified, added_by, aadhar_img_url, pan_img_url, card_front_img_url, branch, source, referral_name, referral_phone, profile_image_url, aadhar_linked_mobile, dob, father_name, cibil_score, address, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25, NOW())
       RETURNING id, name, email, phone, pan, status, created_at`,
      [name.trim(), email.trim(), phone.trim(), pan.trim().toUpperCase(),
       aadhar.trim(), acc_number.trim(),
       account_number?.trim() || null, ifsc_code?.trim() || null,
       pan_verified === 'true' || pan_verified === true,
       aadhar_verified === 'true' || aadhar_verified === true,
       bank_verified === 'true' || bank_verified === true,
       req.user.id,
       aadhar_img_url?.trim() || null, pan_img_url?.trim() || null,
       card_front_img_url?.trim() || null, validatedBranch,
       source?.trim() || null, referral_name?.trim() || null,
       referral_phone?.trim() || null, profile_image_url || null, aadhar_linked_mobile || null, dob || null, father_name || null, cibil_score || null,
       address?.trim() || null]
    )
    await invalidateCustomerCache()
    res.status(201).json({ message: 'Customer request submitted for admin approval', customer: r.rows[0] })
  } catch (err) {
    if (err.code === '23505') {
      if (err.constraint && err.constraint.includes('email')) {
        return res.status(409).json({ error: 'This email is already registered with another customer' })
      }
      return res.status(409).json({ error: 'A customer with this information already exists' })
    }
    res.status(500).json({ error: err.message })
  }
})

// ── Upload KYC document to S3 ───────────────────────────────
router.post(
  '/upload-kyc',
  authMiddleware,
  upload.fields([
    { name: 'aadhar_img',     maxCount: 1 },
    { name: 'pan_img',        maxCount: 1 },
    { name: 'card_front_img', maxCount: 1 },
  ]),
  (req, res) => {
    const urls = {}
    if (req.files?.aadhar_img)     urls.aadhar_img_url     = req.files.aadhar_img[0].path
    if (req.files?.pan_img)        urls.pan_img_url        = req.files.pan_img[0].path
    if (req.files?.card_front_img) urls.card_front_img_url = req.files.card_front_img[0].path
    if (!Object.keys(urls).length) return res.status(400).json({ error: 'No files uploaded' })
    res.json(urls)
  }
)


// ── Customer Cards ───────────────────────
router.get('/:id/cards', authMiddleware, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM customer_cards WHERE customer_id = $1 ORDER BY created_at DESC', [req.params.id]);
    res.json(r.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/cards', authMiddleware, async (req, res) => {
  try {
    const { bank_name, last_4_digits, due_date_day } = req.body;
    if (!bank_name || !last_4_digits) {
      return res.status(400).json({ error: 'Missing card details: bank name and last 4 digits are required' });
    }

    // Check if card with same bank and last 4 digits already exists for this customer
    const existing = await pool.query(
      `SELECT id FROM customer_cards 
       WHERE customer_id = $1 AND LOWER(TRIM(bank_name)) = LOWER(TRIM($2)) AND TRIM(last_4_digits) = TRIM($3)`,
      [req.params.id, bank_name, last_4_digits]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({ error: `Card for ${bank_name} ending in ${last_4_digits} is already added for this customer.` });
    }

    const q = `
      INSERT INTO customer_cards (customer_id, bank_name, last_4_digits, due_date_day)
      VALUES ($1, $2, $3, $4) RETURNING *
    `;
    const r = await pool.query(q, [req.params.id, bank_name, last_4_digits, due_date_day ? parseInt(due_date_day) : null]);
    res.json(r.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: `This card has already been added.` });
    }
    res.status(500).json({ error: err.message });
  }
});

// Update an existing customer card
router.put('/:id/cards/:cardId', authMiddleware, async (req, res) => {
  try {
    const { bank_name, last_4_digits, due_date_day } = req.body;
    if (!bank_name || !last_4_digits) {
      return res.status(400).json({ error: 'Missing card details: bank name and last 4 digits are required' });
    }

    // Check duplicate among other cards
    const existing = await pool.query(
      `SELECT id FROM customer_cards 
       WHERE customer_id = $1 AND LOWER(TRIM(bank_name)) = LOWER(TRIM($2)) AND TRIM(last_4_digits) = TRIM($3) AND id != $4`,
      [req.params.id, bank_name, last_4_digits, req.params.cardId]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({ error: `Another card for ${bank_name} ending in ${last_4_digits} already exists for this customer.` });
    }

    const q = `
      UPDATE customer_cards 
      SET bank_name = $1, last_4_digits = $2, due_date_day = $3
      WHERE id = $4 AND customer_id = $5
      RETURNING *
    `;
    const r = await pool.query(q, [bank_name.trim(), last_4_digits.trim(), due_date_day ? parseInt(due_date_day) : null, req.params.cardId, req.params.id]);
    if (!r.rows.length) return res.status(404).json({ error: 'Card not found' });
    res.json(r.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete a customer card
router.delete('/:id/cards/:cardId', authMiddleware, async (req, res) => {
  try {
    const r = await pool.query('DELETE FROM customer_cards WHERE id = $1 AND customer_id = $2 RETURNING id', [req.params.cardId, req.params.id]);
    if (!r.rows.length) return res.status(404).json({ error: 'Card not found' });
    res.json({ message: 'Card deleted successfully', id: r.rows[0].id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router
