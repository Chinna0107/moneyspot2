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

// PAN Verification
exports.verifyPan = async (req, res) => {
  try {
    const { pan } = req.body;
    if (!pan) return res.status(400).json({ success: false, message: 'PAN number is required' });

    // TODO: Update the endpoint path based on IDTO API Docs
    const response = await axios.post(`${IDTO_BASE_URL}/v2/verify/pan_detailed`, {
      pan_number: pan,
      user_consent: true
    }, { headers: getHeaders() });

    console.log('--- AADHAAR VERIFY RESULT ---');
    console.log(JSON.stringify(response.data, null, 2));
    res.json({ success: true, data: response.data });
  } catch (error) {
    console.error('PAN Verify Error:', error.response?.data || error.message);
    res.status(500).json({ success: false, message: 'PAN Verification failed', error: error.response?.data });
  }
};

// Aadhaar Send OTP
exports.sendAadhaarOtp = async (req, res) => {
  try {
    const aadhaar_number = req.body.aadhaar_number || req.body.id_number;
    if (!aadhaar_number) return res.status(400).json({ success: false, message: 'Aadhaar number is required' });

    // TODO: Update the endpoint path based on IDTO API Docs
    const response = await axios.post(`${IDTO_BASE_URL}/v2/verify/okyc_generate_otp`, {
      aadhaar_number,
      user_consent: true
    }, { headers: getHeaders() });

    console.log('--- AADHAAR VERIFY RESULT ---');
    console.log(JSON.stringify(response.data, null, 2));
    res.json({ success: true, data: response.data });
  } catch (error) {
    console.error('Aadhaar Send OTP Error:', error.response?.data || error.message);
    res.status(500).json({ success: false, message: 'Failed to send Aadhaar OTP', error: error.response?.data });
  }
};

// Aadhaar Verify OTP
exports.verifyAadhaarOtp = async (req, res) => {
  try {
    const { client_id, otp } = req.body; // client_id returned from send-otp
    if (!client_id || !otp) return res.status(400).json({ success: false, message: 'Client ID and OTP are required' });

    // TODO: Update the endpoint path based on IDTO API Docs
    const response = await axios.post(`${IDTO_BASE_URL}/v2/verify/okyc_get_result`, {
      session_id: client_id,
      otp,
      user_consent: true
    }, { headers: getHeaders() });

    console.log('--- AADHAAR VERIFY RESULT ---');
    console.log(JSON.stringify(response.data, null, 2));
    res.json({ success: true, data: response.data });
  } catch (error) {
    console.error('Aadhaar Verify OTP Error:', error.response?.data || error.message);
    res.status(500).json({ success: false, message: 'Failed to verify Aadhaar OTP', error: error.response?.data });
  }
};


// Bank Account Verification
exports.verifyBank = async (req, res) => {
  try {
    const { account_number, ifsc_code } = req.body;
    if (!account_number || !ifsc_code) {
      return res.status(400).json({ success: false, message: 'Account Number and IFSC Code are required' });
    }

    // TODO: Update the endpoint path based on IDTO API Docs
    const response = await axios.post(`${IDTO_BASE_URL}/v2/verify/bank_verification`, {
      account_number,
      ifsc: ifsc_code,
      user_consent: true
    }, { headers: getHeaders() });

    console.log('--- AADHAAR VERIFY RESULT ---');
    console.log(JSON.stringify(response.data, null, 2));
    res.json({ success: true, data: response.data });
  } catch (error) {
    console.error('Bank Verify Error:', error.response?.data || error.message);
    res.status(500).json({ success: false, message: 'Bank Verification failed', error: error.response?.data });
  }
};


// CIBIL Check
exports.verifyCibil = async (req, res) => {
  try {
    const { name, mobile, pan } = req.body;
    if (!name || !mobile || !pan) {
      return res.status(400).json({ success: false, message: 'Name, Mobile, and PAN are required' });
    }

    // TODO: Update the endpoint path based on IDTO API Docs
    const response = await axios.post(IDTO_BASE_URL + '/verify/credit_report', {
      name,
      mobile,
      pan,
      user_consent: true
    }, { headers: getHeaders() });

    console.log('--- AADHAAR VERIFY RESULT ---');
    console.log(JSON.stringify(response.data, null, 2));
    res.json({ success: true, data: response.data });
  } catch (error) {
    console.error('CIBIL Verify Error:', error.response?.data || error.message);
    res.status(500).json({ success: false, message: 'CIBIL Verification failed', error: error.response?.data });
  }
};
