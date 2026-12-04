const axios = require('axios');

const IDTO_CLIENT_ID = process.env.IDTO_CLIENT_ID;
const IDTO_API_KEY = process.env.IDTO_API_KEY;
const IDTO_BASE_URL = process.env.IDTO_BASE_URL || 'https://prod.idto.ai';

const getHeaders = () => ({
  'X-Client-ID': IDTO_CLIENT_ID,
  'X-API-Key': IDTO_API_KEY,
  'Content-Type': 'application/json',
  'Accept': 'application/json'
});

const extractErrorMessage = (error, fallback) => {
  const data = error.response?.data;
  if (typeof data === 'string' && data.trim()) return data;
  if (data && typeof data === 'object') {
    return data.message || data.error_message || data.detail || (typeof data.error === 'string' ? data.error : null) || fallback;
  }
  return error.message || fallback;
};

// PAN Verification
exports.verifyPan = async (req, res) => {
  try {
    const { pan } = req.body;
    if (!pan) return res.status(400).json({ success: false, message: 'PAN number is required' });

    const response = await axios.post(`${IDTO_BASE_URL}/v2/verify/pan_detailed`, {
      pan_number: pan,
      user_consent: true
    }, { headers: getHeaders() });

    res.json({ success: true, data: response.data });
  } catch (error) {
    console.error('PAN Verify Error:', error.response?.data || error.message);
    const msg = extractErrorMessage(error, 'PAN Verification failed');
    res.status(error.response?.status || 500).json({ success: false, message: msg, error: msg, details: error.response?.data });
  }
};

// Aadhaar Send OTP
exports.sendAadhaarOtp = async (req, res) => {
  try {
    const aadhaar_number = req.body.aadhaar_number || req.body.id_number;
    if (!aadhaar_number) return res.status(400).json({ success: false, message: 'Aadhaar number is required' });

    const response = await axios.post(`${IDTO_BASE_URL}/v2/verify/okyc_generate_otp`, {
      aadhaar_number,
      user_consent: true
    }, { headers: getHeaders() });

    res.json({ success: true, data: response.data });
  } catch (error) {
    console.error('Aadhaar Send OTP Error:', error.response?.data || error.message);
    const msg = extractErrorMessage(error, 'Failed to send Aadhaar OTP');
    res.status(error.response?.status || 500).json({ success: false, message: msg, error: msg, details: error.response?.data });
  }
};

// Aadhaar Verify OTP
exports.verifyAadhaarOtp = async (req, res) => {
  try {
    const { client_id, otp } = req.body;
    if (!client_id || !otp) return res.status(400).json({ success: false, message: 'Client ID and OTP are required' });

    const response = await axios.post(`${IDTO_BASE_URL}/v2/verify/okyc_get_result`, {
      session_id: client_id,
      otp,
      user_consent: true
    }, { headers: getHeaders() });

    res.json({ success: true, data: response.data });
  } catch (error) {
    console.error('Aadhaar Verify OTP Error:', error.response?.data || error.message);
    const msg = extractErrorMessage(error, 'Failed to verify Aadhaar OTP');
    res.status(error.response?.status || 500).json({ success: false, message: msg, error: msg, details: error.response?.data });
  }
};

// Bank Account Verification
exports.verifyBank = async (req, res) => {
  try {
    const { account_number, ifsc_code } = req.body;
    if (!account_number || !ifsc_code) {
      return res.status(400).json({ success: false, message: 'Account Number and IFSC Code are required' });
    }

    const response = await axios.post(`${IDTO_BASE_URL}/v2/verify/bank_verification`, {
      account_number,
      ifsc: ifsc_code,
      user_consent: true
    }, { headers: getHeaders() });

    res.json({ success: true, data: response.data });
  } catch (error) {
    console.error('Bank Verify Error:', error.response?.data || error.message);
    const msg = extractErrorMessage(error, 'Bank Verification failed');
    res.status(error.response?.status || 500).json({ success: false, message: msg, error: msg, details: error.response?.data });
  }
};

// CIBIL Check
exports.verifyCibil = async (req, res) => {
  try {
    const { name, mobile, pan } = req.body;
    if (!name || !mobile || !pan) {
      return res.status(400).json({ success: false, message: 'Name, Mobile, and PAN are required' });
    }

    const response = await axios.post(IDTO_BASE_URL + '/verify/credit_report', {
      name,
      mobile,
      pan,
      user_consent: true
    }, { headers: getHeaders() });

    res.json({ success: true, data: response.data });
  } catch (error) {
    console.error('CIBIL Verify Error:', error.response?.data || error.message);
    const msg = extractErrorMessage(error, 'CIBIL Verification failed');
    res.status(error.response?.status || 500).json({ success: false, message: msg, error: msg, details: error.response?.data });
  }
};
