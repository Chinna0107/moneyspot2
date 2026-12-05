const nodemailer = require('nodemailer');
const axios = require('axios');

// Temporary in-memory store for OTPs (in production, use Redis or DB)
const otpStore = {};

const getSmtpCredentials = () => ({
  host: (process.env.SMTP_HOST || 'smtp.gmail.com').trim(),
  port: Number(process.env.SMTP_PORT) || 587,
  user: (process.env.SMTP_USER || process.env.EMAIL_USER || '').trim(),
  pass: (process.env.SMTP_PASS || process.env.EMAIL_PASS || '').trim(),
})

const createSmtpTransporter = (portOverride) => {
  const { host, port, user, pass } = getSmtpCredentials()
  const activePort = Number(portOverride) || port
  return nodemailer.createTransport({
    host,
    port: activePort,
    secure: activePort === 465,
    auth: { user, pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  })
}

const sendViaSmtpWithFallback = async (mailOptions) => {
  const { port } = getSmtpCredentials()
  const portsToTry = Array.from(new Set([port, 587, 465].filter(Boolean)))
  let lastErr = null

  for (const candidatePort of portsToTry) {
    try {
      const t = createSmtpTransporter(candidatePort)
      return await t.sendMail(mailOptions)
    } catch (err) {
      lastErr = err
      const isConnErr = ['ECONNREFUSED', 'ETIMEDOUT', 'ESOCKET', 'ECONNRESET', 'EHOSTUNREACH'].includes(err.code)
        || /ECONNREFUSED|ETIMEDOUT|greeting never received|socket close/i.test(err.message || '')
      if (!isConnErr) throw err
      console.warn(`[SMTP] Port ${candidatePort} failed (${err.code || err.message}); trying next port...`)
    }
  }
  throw lastErr
}

// --- Mobile OTP (MSG91 Integration) ---
exports.sendMobileOtp = async (req, res) => {
  try {
    const { phone, templateType = 'customer_registration' } = req.body;
    if (!phone) return res.status(400).json({ success: false, message: 'Phone number is required' });

    const authKey = process.env.MSG91_AUTH_KEY;
    
    // Map template types to their respective env variables
    const templateMap = {
      'customer_registration': process.env.MSG91_TEMPLATE_CUSTOMER_REGISTRATION || process.env.MSG91_TEMPLATE_ID,
      'customer_login': process.env.MSG91_TEMPLATE_CUSTOMER_LOGIN,
      'employee_login': process.env.MSG91_TEMPLATE_EMPLOYEE_LOGIN,
      'password_reset': process.env.MSG91_TEMPLATE_PASSWORD_RESET,
      'branch_login': process.env.MSG91_TEMPLATE_BRANCH_LOGIN,
    };

    const templateId = templateMap[templateType] || process.env.MSG91_TEMPLATE_ID;

    // Format phone number to include country code if not present (assuming India 91 for now)
    const formattedPhone = phone.startsWith('91') && phone.length === 12 ? phone : (phone.length === 10 ? `91${phone}` : phone);

    // Generate a 6-digit OTP
    const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString();

    // Store it in our local store for verification
    otpStore[phone] = generatedOtp;

    if (!authKey || !templateId) {
      console.log(`[MSG91 STUB] Missing Auth Key or Template ID for type '${templateType}'. Generated OTP for ${phone}: ${generatedOtp}`);
      return res.json({ success: true, message: 'OTP generated successfully' });
    }

    console.log(`[MSG91] Sending OTP ${generatedOtp} to ${formattedPhone} via Flow API`);
    
    // Call MSG91 Flow API (since your templates are Transactional SMS templates, not OTP templates)
    const url = `https://control.msg91.com/api/v5/flow/`;
    const payload = {
      template_id: templateId,
      short_url: "0",
      recipients: [
        {
          mobiles: formattedPhone,
          num: generatedOtp
        }
      ]
    };

    const response = await axios.post(url, payload, {
      headers: {
        'authkey': authKey,
        'Content-Type': 'application/json'
      }
    });
    
    if (response.data.type === 'success') {
      res.json({ success: true, message: 'OTP sent successfully via MSG91' });
    } else {
      console.error('MSG91 Send OTP Error Response:', response.data);
      res.status(500).json({ success: false, message: 'Failed to send Mobile OTP via MSG91', details: response.data.message });
    }
  } catch (error) {
    console.error('Mobile Send OTP Error:', error.response?.data || error.message);
    res.status(500).json({ success: false, message: 'Failed to send Mobile OTP' });
  }
};

exports.verifyMobileOtp = async (req, res) => {
  try {
    const { phone, otp } = req.body;
    if (!phone || !otp) return res.status(400).json({ success: false, message: 'Phone and OTP are required' });

    const authKey = process.env.MSG91_AUTH_KEY;
    
    // Verify using our internal store
    const storedOtp = otpStore[phone];
    
    if (storedOtp && String(otp).trim() === String(storedOtp).trim()) {
      delete otpStore[phone];
      return res.json({ success: true, message: 'Mobile verified successfully' });
    } else {
      console.error('MSG91 Verify OTP Error: Invalid OTP provided');
      return res.status(400).json({ success: false, error: 'Invalid Mobile OTP' });
    }
  } catch (error) {
    console.error('Mobile Verify OTP Error:', error.response?.data || error.message);
    res.status(500).json({ success: false, message: 'Failed to verify Mobile OTP' });
  }
};

// --- Email OTP (MSG91 HTTP API with SMTP fallback) ---
exports.sendEmailOtp = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, error: 'Email is required', message: 'Email is required' });

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    otpStore[email] = otp;

    const authKey = process.env.MSG91_AUTH_KEY;
    const senderEmail = process.env.MSG91_FROM_EMAIL || process.env.SMTP_USER || process.env.EMAIL_USER || 'no-reply@login.moneyspotfintech.com';
    const domain = process.env.MSG91_EMAIL_DOMAIN || senderEmail.split('@')[1] || 'login.moneyspotfintech.com';
    const emailTemplateId = process.env.MSG91_EMAIL_TEMPLATE_ID;

    if (authKey && emailTemplateId) {
      try {
        const payload = {
          recipients: [
            {
              to: [{ email }],
              variables: { otp, OTP: otp, code: otp, VAR1: otp },
            },
          ],
          from: { email: senderEmail, name: 'MoneySpot' },
          domain,
          template_id: emailTemplateId,
        };

        await axios.post('https://control.msg91.com/api/v5/email/send', payload, {
          headers: {
            authkey: authKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
        });
        console.log(`[MSG91 Email] Sent OTP to ${email}`);
        return res.json({ success: true, message: 'Email OTP sent successfully' });
      } catch (msg91Err) {
        console.warn('MSG91 Email API failed, falling back to SMTP:', msg91Err.response?.data || msg91Err.message);
      }
    }

    const smtpCreds = getSmtpCredentials();
    if (smtpCreds.user && smtpCreds.pass) {
      await sendViaSmtpWithFallback({
        from: `"MoneySpot" <${senderEmail}>`,
        to: email,
        subject: 'Your MoneySpot Verification OTP',
        text: `Your MoneySpot verification OTP is ${otp}. It is valid for 10 minutes.`,
        html: `<div style="font-family:Arial,sans-serif;padding:20px;max-width:480px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="color:#402070;margin:0 0 12px;">MoneySpot Verification</h2>
          <p style="color:#334155;font-size:14px;">Use the OTP below to verify your email address:</p>
          <div style="font-size:28px;font-weight:800;letter-spacing:6px;color:#402070;background:#f8fafc;padding:14px;text-align:center;border-radius:8px;margin:16px 0;">${otp}</div>
          <p style="color:#64748b;font-size:12px;margin:0;">If you did not request this OTP, please ignore this email.</p>
        </div>`,
      });
      console.log(`[SMTP Email] Sent OTP to ${email}`);
      return res.json({ success: true, message: 'Email OTP sent successfully' });
    }

    console.log(`[Email STUB] No email provider configured. OTP for ${email} is ${otp}`);
    return res.json({ success: true, message: 'OTP generated (no SMTP configured)' });
  } catch (error) {
    console.error('Email Send OTP Error:', error.response?.data || error.message);
    const errMsg = error.response?.data?.message || error.message || 'Failed to send Email OTP';
    res.status(500).json({ success: false, error: errMsg, message: errMsg });
  }
};

exports.verifyEmailOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) return res.status(400).json({ success: false, message: 'Email and OTP are required' });

    const storedOtp = otpStore[email];
    if (storedOtp && String(otp).trim() === String(storedOtp).trim()) {
      delete otpStore[email];
      res.json({ success: true, message: 'Email verified successfully' });
    } else {
      res.status(400).json({ success: false, error: 'Invalid Email OTP' });
    }
  } catch (error) {
    console.error('Email Verify OTP Error:', error);
    res.status(500).json({ success: false, message: 'Failed to verify Email OTP' });
  }
};