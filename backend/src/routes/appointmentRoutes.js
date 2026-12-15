const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listAppointments,
  createAppointment,
  updateAppointmentStatus
} = require('../controllers/appointmentController');

const router = express.Router();
router.use(verifyToken);
router.get('/', authorizeRoles('admin', 'asistente', 'odontologo'), listAppointments);
router.post('/', authorizeRoles('admin', 'asistente'), createAppointment);
router.patch('/:id/status', authorizeRoles('admin', 'asistente'), updateAppointmentStatus);

module.exports = router;
