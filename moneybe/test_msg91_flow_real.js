require('dotenv').config();
const axios = require('axios');

async function testMsg91FlowReal() {
  const phone = '918179860935'; // user's phone from screenshot
  const templateId = process.env.MSG91_TEMPLATE_ID || '6a999dea37182af5a9064d12';
  const authKey = process.env.MSG91_AUTH_KEY;

  if (!authKey) {
    console.log('Missing MSG91_AUTH_KEY');
    return;
  }

  const otp = '999999';
  console.log(`Sending via Flow API OTP ${otp} to ${phone}`);

  try {
    const url = `https://control.msg91.com/api/v5/flow/`;
    const payload = {
      template_id: templateId,
      short_url: "0",
      recipients: [
        {
          mobiles: phone,
          num: otp
        }
      ]
    };

    const response = await axios.post(url, payload, {
      headers: {
        'authkey': authKey,
        'Content-Type': 'application/json'
      }
    });
    console.log('MSG91 Flow Response:', response.data);
  } catch (error) {
    console.error('MSG91 Error:', error.response ? error.response.data : error.message);
  }
}

testMsg91FlowReal();
