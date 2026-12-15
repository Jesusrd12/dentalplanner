const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listProcedureOptions,
  listProcedures,
  createProcedure
} = require('../controllers/procedureController');

const router = express.Router();
router.use(verifyToken);
router.get('/options', authorizeRoles('odontologo'), listProcedureOptions);
router.get('/', authorizeRoles('odontologo'), listProcedures);
router.post('/', authorizeRoles('odontologo'), createProcedure);

module.exports = router;
