const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const { login, getCurrentUser } = require('../controllers/authController');

const router = express.Router();
router.post('/login', login);
router.get('/me', verifyToken, getCurrentUser);

module.exports = router;
