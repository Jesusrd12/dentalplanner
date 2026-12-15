const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const { getControlReports } = require('../controllers/reportController');

const router = express.Router();
router.use(verifyToken);
router.get('/', authorizeRoles('admin'), getControlReports);

module.exports = router;
