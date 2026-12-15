const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listClinicalAttentionOptions,
  listClinicalAttentions,
  createClinicalAttention
} = require('../controllers/clinicalAttentionController');

const router = express.Router();
router.use(verifyToken);
router.get('/options', authorizeRoles('odontologo'), listClinicalAttentionOptions);
router.get('/', authorizeRoles('odontologo'), listClinicalAttentions);
router.post('/', authorizeRoles('odontologo'), createClinicalAttention);

module.exports = router;
