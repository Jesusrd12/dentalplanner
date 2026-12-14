const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listBlocks,
  createBlock,
  deactivateBlock
} = require('../controllers/blockController');

const router = express.Router();
router.use(verifyToken);
router.get('/', authorizeRoles('admin', 'asistente', 'odontologo'), listBlocks);
router.post('/', authorizeRoles('admin', 'asistente'), createBlock);
router.patch('/:id/cancel', authorizeRoles('admin', 'asistente'), deactivateBlock);

module.exports = router;
