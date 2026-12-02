require('dotenv').config();
const axios = require('axios');

async function testMsg91() {
  const phone = '918179860988';
  const templateId = '6a999dea37182af5a9064d12'; // Customer Registration template
  const authKey = process.env.MSG91_AUTH_KEY;

  if (!authKey) {
    console.log('Missing MSG91_AUTH_KEY in .env');
    return;
  }

  // Generate a random 6 digit OTP for testing
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  console.log(`Sending explicit OTP ${otp} to ${phone}`);

  try {
    // We pass &otp= in the URL so MSG91 uses our OTP instead of generating one
    const url = `https://control.msg91.com/api/v5/otp?template_id=${templateId}&mobile=${phone}&authkey=${authKey}&otp=${otp}`;
    
    // We pass the template variable in the JSON body
    const payload = {
      "num": otp
    };

    const response = await axios.post(url, payload);
    console.log('MSG91 Response:', response.data);
  } catch (error) {
    console.error('MSG91 Error:', error.response ? error.response.data : error.message);
  }
}

testMsg91();
