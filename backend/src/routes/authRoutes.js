const express = require('express');
const authJwt = require('../middlewares/authJwt');
const { login, getCurrentUser } = require('../controllers/authController');

const router = express.Router();
router.post('/login', login);
router.get('/me', authJwt, getCurrentUser);

module.exports = router;
