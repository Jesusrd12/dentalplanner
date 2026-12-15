require('dotenv').config();

const express = require('express');
const cors = require('cors');
const pool = require('./src/config/db');
const authRoutes = require('./src/routes/authRoutes');
const patientRoutes = require('./src/routes/patientRoutes');
const appointmentRoutes = require('./src/routes/appointmentRoutes');
const odontologistRoutes = require('./src/routes/odontologistRoutes');
const chairRoutes = require('./src/routes/chairRoutes');
const blockRoutes = require('./src/routes/blockRoutes');
const treatmentPlanRoutes = require('./src/routes/treatmentPlanRoutes');
const procedureRoutes = require('./src/routes/procedureRoutes');
const consentRoutes = require('./src/routes/consentRoutes');
const historyRoutes = require('./src/routes/historyRoutes');
const continuityRoutes = require('./src/routes/continuityRoutes');
const reportRoutes = require('./src/routes/reportRoutes');
const clinicalAttentionRoutes = require('./src/routes/clinicalAttentionRoutes');
const userRoutes = require('./src/routes/userRoutes');

const requiredEnvironment = ['JWT_SECRET', 'DB_HOST', 'DB_USER', 'DB_NAME'];
const missingEnvironment = requiredEnvironment.filter((key) => !process.env[key]);
if (missingEnvironment.length) {
  throw new Error(`Faltan variables de entorno: ${missingEnvironment.join(', ')}`);
}

const app = express();
app.use(cors({ origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5500' }));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', async (req, res, next) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    return next(error);
  }
});
app.use('/api/auth', authRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/pacientes', patientRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/odontologists', odontologistRoutes);
app.use('/api/odontologos', odontologistRoutes);
app.use('/api/chairs', chairRoutes);
app.use('/api/consultorios', chairRoutes);
app.use('/api/blocks', blockRoutes);
app.use('/api/bloqueos', blockRoutes);
app.use('/api/treatment-plans', treatmentPlanRoutes);
app.use('/api/planes-tratamiento', treatmentPlanRoutes);
app.use('/api/procedures', procedureRoutes);
app.use('/api/procedimientos', procedureRoutes);
app.use('/api/consents', consentRoutes);
app.use('/api/consentimientos', consentRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/historial', historyRoutes);
app.use('/api/continuity', continuityRoutes);
app.use('/api/continuidad', continuityRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/reportes', reportRoutes);
app.use('/api/clinical-attentions', clinicalAttentionRoutes);
app.use('/api/atenciones-clinicas', clinicalAttentionRoutes);
app.use('/api/users', userRoutes);
app.use('/api/usuarios', userRoutes);

app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));
app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  return res.status(500).json({ error: 'Error interno del servidor.' });
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  console.log(`DentalPlanner API escuchando en http://localhost:${port}`);
});
