const nodemailer = require('nodemailer');
const axios = require('axios');

// Temporary in-memory store for OTPs (in production, use Redis or DB)
const otpStore = {};

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: process.env.SMTP_PORT || 587,
  secure: false, // true for 465, false for other ports
  auth: {
    user: process.env.SMTP_USER || process.env.EMAIL_USER,
    pass: process.env.SMTP_PASS || process.env.EMAIL_PASS,
  },
});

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

// --- Email OTP (MSG91 HTTP API) ---
exports.sendEmailOtp = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, message: 'Email is required' });

    // Generate a 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    otpStore[email] = otp;

    const authKey = process.env.MSG91_AUTH_KEY;
    if (!authKey) {
      console.log(`[Email STUB] MSG91 Auth Key not set. OTP for ${email} is ${otp}`);
      return res.json({ success: true, message: 'OTP sent (Logged to console because Auth Key is not configured)' });
    }

    const senderEmail = process.env.SMTP_USER || process.env.EMAIL_USER || 'emailer@login.moneyspotfintech.com';
    // Extract domain from sender email for MSG91
    const domain = senderEmail.split('@')[1] || 'login.moneyspotfintech.com';

    const payload = {
      to: [{ email: email }],
      from: { email: senderEmail, name: "MoneySpot" },
      domain: domain,
      template_id: "moneyspot_otp",
      // Include multiple case variations to ensure it matches the template variable name
      variables: {
        otp: otp,
        OTP: otp,
        code: otp,
        VAR1: otp
      }
    };

    const response = await axios.post('https://control.msg91.com/api/v5/email/send', payload, {
      headers: {
        'authkey': authKey,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }
    });

    console.log(`[MSG91 Email] Sent OTP to ${email}`);
    res.json({ success: true, message: 'Email OTP sent successfully via MSG91 HTTP API' });
  } catch (error) {
    console.error('Email Send OTP Error:', error.response?.data || error.message);
    res.status(500).json({ success: false, message: 'Failed to send Email OTP' });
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