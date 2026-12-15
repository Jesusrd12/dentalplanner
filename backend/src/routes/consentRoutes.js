const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listConsentOptions,
  listConsents,
  createConsent
} = require('../controllers/consentController');

const router = express.Router();
router.use(verifyToken);
router.get('/options', authorizeRoles('odontologo'), listConsentOptions);
router.get('/', authorizeRoles('odontologo'), listConsents);
router.post('/', authorizeRoles('odontologo'), createConsent);

module.exports = router;
