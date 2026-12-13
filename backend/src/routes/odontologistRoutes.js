const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listOdontologists,
  createOdontologist
} = require('../controllers/odontologistController');

const router = express.Router();
router.use(verifyToken);
router.get('/', authorizeRoles('admin', 'asistente'), listOdontologists);
router.post('/', authorizeRoles('admin'), createOdontologist);

module.exports = router;
