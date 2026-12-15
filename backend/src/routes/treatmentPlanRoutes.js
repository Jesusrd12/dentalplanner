const express = require('express');
const verifyToken = require('../middlewares/authJwt');
const authorizeRoles = require('../middlewares/checkRole');
const {
  listTreatmentPlanOptions,
  listTreatmentPlans,
  createTreatmentPlan,
  listPendingTreatmentPlans,
  registerTreatmentPlanDecision,
  listTreatmentPlanVersions,
  createTreatmentPlanVersion
} = require('../controllers/treatmentPlanController');

const router = express.Router();
router.use(verifyToken);
router.get('/options', authorizeRoles('odontologo'), listTreatmentPlanOptions);
router.get('/pending', authorizeRoles('odontologo'), listPendingTreatmentPlans);
router.get('/', authorizeRoles('odontologo'), listTreatmentPlans);
router.post('/', authorizeRoles('odontologo'), createTreatmentPlan);
router.post('/:id/decision', authorizeRoles('odontologo'), registerTreatmentPlanDecision);
router.get('/:id/versions', authorizeRoles('odontologo'), listTreatmentPlanVersions);
router.post('/:id/versions', authorizeRoles('odontologo'), createTreatmentPlanVersion);

module.exports = router;
