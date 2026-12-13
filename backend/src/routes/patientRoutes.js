const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const { listPatients, createPatient } = require('../controllers/patientController');

const router = express.Router();
router.use(verifyToken);
router.get('/', authorizeRoles('admin', 'asistente'), listPatients);
router.post('/', authorizeRoles('admin', 'asistente'), createPatient);

module.exports = router;
