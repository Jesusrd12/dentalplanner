const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listUsers,
  createUser,
  updateUserStatus,
  listAuditLogs
} = require('../controllers/userController');

const router = express.Router();
router.use(verifyToken);
router.get('/audit', authorizeRoles('admin'), listAuditLogs);
router.get('/', authorizeRoles('admin'), listUsers);
router.post('/', authorizeRoles('admin'), createUser);
router.patch('/:id', authorizeRoles('admin'), updateUserStatus);

module.exports = router;
