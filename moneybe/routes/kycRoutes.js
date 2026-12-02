const express = require('express');
const router = express.Router();
const kycController = require('../controllers/kycController');

router.post('/pan/verify', kycController.verifyPan);
router.post('/aadhaar/send-otp', kycController.sendAadhaarOtp);
router.post('/aadhaar/verify-otp', kycController.verifyAadhaarOtp);

router.post('/bank/verify', kycController.verifyBank);

router.post('/cibil/verify', kycController.verifyCibil);

module.exports = router;
