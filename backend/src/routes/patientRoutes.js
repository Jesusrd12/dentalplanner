const express = require('express');
const authJwt = require('../middlewares/authJwt');
const checkRole = require('../middlewares/checkRole');
const { listPatients, createPatient } = require('../controllers/patientController');

const router = express.Router();
router.use(authJwt);
router.get('/', listPatients);
router.post('/', checkRole('admin', 'asistente', 'recepcionista'), createPatient);

module.exports = router;
