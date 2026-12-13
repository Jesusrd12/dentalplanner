const express = require('express');
const authJwt = require('../middlewares/authJwt');
const checkRole = require('../middlewares/checkRole');
const {
  listAppointments,
  createAppointment
} = require('../controllers/appointmentController');

const router = express.Router();
router.use(authJwt);
router.get('/', listAppointments);
router.post('/', checkRole('admin', 'asistente', 'recepcionista'), createAppointment);

module.exports = router;
