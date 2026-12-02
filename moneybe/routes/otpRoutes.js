const express = require('express');
const router = express.Router();
const otpController = require('../controllers/otpController');

router.post('/mobile/send', otpController.sendMobileOtp);
router.post('/mobile/verify', otpController.verifyMobileOtp);

router.post('/email/send', otpController.sendEmailOtp);
router.post('/email/verify', otpController.verifyEmailOtp);

module.exports = router;