const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listTreatmentPlanOptions,
  listTreatmentPlans,
  createTreatmentPlan
} = require('../controllers/treatmentPlanController');

const router = express.Router();
router.use(verifyToken);
router.get('/options', authorizeRoles('odontologo'), listTreatmentPlanOptions);
router.get('/', authorizeRoles('odontologo'), listTreatmentPlans);
router.post('/', authorizeRoles('odontologo'), createTreatmentPlan);

module.exports = router;
