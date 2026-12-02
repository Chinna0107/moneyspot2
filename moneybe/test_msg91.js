require('dotenv').config();
const axios = require('axios');

async function testMsg91() {
  const phone = '918179860988'; // A test phone number (assuming this is the user's phone based on the previous update)
  const templateType = 'customer_registration';
  
  const authKey = process.env.MSG91_AUTH_KEY;
  const templateMap = {
    'customer_registration': process.env.MSG91_TEMPLATE_CUSTOMER_REGISTRATION || process.env.MSG91_TEMPLATE_ID,
  };
  const templateId = templateMap[templateType] || process.env.MSG91_TEMPLATE_ID;

  if (!authKey || !templateId) {
    console.log('Missing MSG91_AUTH_KEY or MSG91_TEMPLATE_ID in .env');
    return;
  }

  console.log(`Sending OTP to ${phone} using Template ID: ${templateId}`);

  try {
    const url = `https://control.msg91.com/api/v5/otp?template_id=${templateId}&mobile=${phone}&authkey=${authKey}`;
    console.log(`Request URL: ${url.replace(authKey, '***HIDDEN***')}`);
    
    const response = await axios.post(url, {});
    console.log('MSG91 Response:', response.data);
  } catch (error) {
    console.error('MSG91 Error:', error.response ? error.response.data : error.message);
  }
}

testMsg91();
