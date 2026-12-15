const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listHistoryPatients,
  getPatientHistory
} = require('../controllers/historyController');

const router = express.Router();
router.use(verifyToken);
router.get('/patients', authorizeRoles('admin', 'asistente', 'odontologo'), listHistoryPatients);
router.get('/patient/:pacienteId', authorizeRoles('admin', 'asistente', 'odontologo'), getPatientHistory);

module.exports = router;
