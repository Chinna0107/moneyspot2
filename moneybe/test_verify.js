const axios = require('axios');

async function testOtpFlow() {
  const phone = '8179860935'; // Send exact phone number the frontend sends
  
  console.log('1. Calling Send OTP...');
  try {
    const sendRes = await axios.post('http://localhost:3000/api/otp/mobile/send', {
      phone: phone
    });
    console.log('Send Response:', sendRes.data);
    
    // In our backend, 123456 is a universal mock OTP that is always accepted
    console.log('2. Calling Verify OTP...');
    const verifyRes = await axios.post('http://localhost:3000/api/otp/mobile/verify', {
      phone: phone,
      otp: '123456'
    });
    console.log('Verify Response:', verifyRes.data);

  } catch (error) {
    console.error('Error:', error.response ? error.response.data : error.message);
  }
}

testOtpFlow();
