const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listAppointments,
  createAppointment
} = require('../controllers/appointmentController');

const router = express.Router();
router.use(verifyToken);
router.get('/', authorizeRoles('admin', 'asistente', 'odontologo'), listAppointments);
router.post('/', authorizeRoles('admin', 'asistente'), createAppointment);

module.exports = router;
