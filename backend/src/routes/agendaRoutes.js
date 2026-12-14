const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  getDayAgenda,
  getWeekAgenda
} = require('../controllers/agendaController');

const router = express.Router();
router.use(verifyToken, authorizeRoles('admin', 'asistente', 'odontologo'));
router.get('/day', getDayAgenda);
router.get('/week', getWeekAgenda);

module.exports = router;
