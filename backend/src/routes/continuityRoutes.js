const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listContinuityOptions,
  scheduleFollowUpAppointment,
  registerDischarge
} = require('../controllers/continuityController');

const router = express.Router();
router.use(verifyToken);
router.get('/options', authorizeRoles('odontologo'), listContinuityOptions);
router.post('/next-appointment', authorizeRoles('odontologo'), scheduleFollowUpAppointment);
router.post('/discharge', authorizeRoles('odontologo'), registerDischarge);

module.exports = router;
