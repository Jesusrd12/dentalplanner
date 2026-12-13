const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listChairs,
  createChair,
  updateChair
} = require('../controllers/chairController');

const router = express.Router();
router.use(verifyToken);
router.get('/', authorizeRoles('admin', 'asistente'), listChairs);
router.post('/', authorizeRoles('admin'), createChair);
router.patch('/:id', authorizeRoles('admin'), updateChair);

module.exports = router;
