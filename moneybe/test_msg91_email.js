const axios = require('axios');

async function testEmail() {
  const url = 'https://control.msg91.com/api/v5/email/send';

  const headers = {
    "Content-Type": "application/json",
    "Accept": "application/json",
    "authkey": "564316A5n2haviL6a99a083P1"
  };

  const body = {
    "recipients": [
      {
        "to": [
          {
            "email": "ceo@moneyspotfintech.com",
            "name": "Vallepu Sudhakar"
          }
        ],
        "variables": {
          "OTP": "123456"
        }
      }
    ],
    "from": {
      "email": "no-reply@moneyspotfintech.com" // Guessing domain based on CEO email
    },
    "domain": "moneyspotfintech.com",
    "template_id": "dummy_template_id" // We don't have the real template ID yet
  };

  try {
    console.log("Sending request to MSG91...");
    const response = await axios.post(url, body, { headers });
    console.log("Response:", response.data);
  } catch (error) {
    console.error("Error Response:", error.response ? error.response.data : error.message);
  }
}

testEmail();
