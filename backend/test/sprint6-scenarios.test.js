require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-sprint6-scenarios';

const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');

const patientRoutes = require('../src/routes/patientRoutes');
const appointmentRoutes = require('../src/routes/appointmentRoutes');
const odontologistRoutes = require('../src/routes/odontologistRoutes');
const chairRoutes = require('../src/routes/chairRoutes');
const blockRoutes = require('../src/routes/blockRoutes');
const treatmentPlanRoutes = require('../src/routes/treatmentPlanRoutes');
const procedureRoutes = require('../src/routes/procedureRoutes');
const consentRoutes = require('../src/routes/consentRoutes');
const historyRoutes = require('../src/routes/historyRoutes');
const continuityRoutes = require('../src/routes/continuityRoutes');
const reportRoutes = require('../src/routes/reportRoutes');

function createToken(role, subject = '10') {
  return jwt.sign(
    { role },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', subject, expiresIn: '10m' }
  );
}

function buildIntegratedApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/patients', patientRoutes);
  app.use('/api/pacientes', patientRoutes);
  app.use('/api/appointments', appointmentRoutes);
  app.use('/api/odontologists', odontologistRoutes);
  app.use('/api/chairs', chairRoutes);
  app.use('/api/blocks', blockRoutes);
  app.use('/api/treatment-plans', treatmentPlanRoutes);
  app.use('/api/procedures', procedureRoutes);
  app.use('/api/consents', consentRoutes);
  app.use('/api/history', historyRoutes);
  app.use('/api/continuity', continuityRoutes);
  app.use('/api/reports', reportRoutes);
  return app;
}

async function withIntegratedStubs(callback) {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const auditedEntities = [];

  pool.execute = async (sql) => {
    if (sql.includes('AS total_atenciones')) {
      return [[{ total_atenciones: 3, total_planes: 2, planes_pendientes: 1, total_procedimientos: 2 }]];
    }
    if (sql.includes('GROUP BY DATE(fecha_atencion)')) {
      return [[{ periodo: '2026-12-14', total: 3 }]];
    }
    if (sql.includes('GROUP BY estado') && sql.includes('FROM Plan_tratamiento')) {
      return [[{ estado: 'aceptado', total: 1 }, { estado: 'propuesto', total: 1 }]];
    }
    if (sql.includes('GROUP BY procedimiento')) {
      return [[{ procedimiento: 'Restauración con resina', total: 2 }]];
    }
    if (sql.includes('GROUP BY estado') && sql.includes('FROM Cita')) {
      return [[{ estado: 'confirmada', total: 2 }]];
    }
    if (sql.includes('FROM Paciente')) {
      return [[{ id: 1, dni: '71234567', nombres: 'Lucía', apellidos: 'Quispe', telefono: '951000111', email: 'lucia@demo.test', fecha_nacimiento: '1996-05-10' }]];
    }
    if (sql.includes('FROM Historia_clinica')) {
      return [[{ id: 1, numero_historia: 'HC-71234567' }]];
    }
    if (sql.includes('FROM Atencion_clinica')) {
      return [[{ id: 4, paciente_id: 1, fecha_atencion: '2026-12-14 09:00:00', motivo_consulta: 'Dolor molar', anamnesis: 'Sensibilidad al frío', examen_bucal: 'Caries pieza 16', odontologo: 'Dr. Mamani' }]];
    }
    if (sql.includes('FROM Plan_tratamiento')) {
      return [[{ id: 8, plan_padre_id: null, atencion_clinica_id: 4, paciente_id: 1, odontologo_id: 2, diagnostico: 'Caries oclusal', plan_propuesto: 'Resina compuesta', estado: 'propuesto', version: 1, es_actual: 1, paciente_dni: '71234567', paciente: 'Lucía Quispe', odontologo: 'Dr. Mamani' }]];
    }
    if (sql.includes('FROM Consentimiento_informado')) {
      return [[{ id: 9, plan_tratamiento_id: 8, estado: 'aceptado', version: 1, observaciones: 'Aceptado' }]];
    }
    if (sql.includes('FROM Procedimiento_clinico')) {
      return [[{ id: 12, atencion_clinica_id: 4, procedimiento: 'Restauración con resina', odontologo: 'Dr. Mamani' }]];
    }
    if (sql.includes('FROM Cita')) {
      return [[{ id: 20, inicio: '2026-12-16 10:00:00', fin: '2026-12-16 10:30:00', estado: 'programada', motivo: 'Control', odontologo: 'Dr. Mamani', consultorio: 'Sillón 1' }]];
    }
    if (sql.includes('FROM Consultorio_sillon')) {
      return [[{ id: 1, codigo: 'S-01', nombre: 'Sillón 1', activo: 1 }]];
    }
    if (sql.includes('FROM Bloqueo_horario')) {
      return [[]];
    }
    return [[]];
  };

  pool.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql, params = []) {
      if (sql.includes('FROM Rol')) return [[{ id: 2 }]];
      if (sql.includes('FROM Odontologo')) return [[{ id: 2, activo: 1, usuario_activo: 1, rol_activo: 1 }]];
      if (sql.includes('FROM Paciente')) return [[{ id: 1, dni: '71234567', activo: 1 }]];
      if (sql.includes('FROM Consultorio_sillon')) return [[{ id: 1, activo: 1 }]];
      if (sql.includes('SELECT id FROM Cita')) return [[]];
      if (sql.includes('SELECT id, estado, activo FROM Cita')) return [[{ id: 20, estado: 'programada', activo: 1 }]];
      if (sql.includes('FROM Bloqueo_horario')) return [[]];
      if (sql.includes('FROM Historia_clinica')) return [[{ id: 1 }]];
      if (sql.includes('FROM Atencion_clinica')) return [[{ id: 4, paciente_id: 1, odontologo_id: 2, activo: 1 }]];
      if (sql.includes('MAX(version)')) return [[{ max_version: 1 }]];
      if (sql.includes('FROM Plan_tratamiento')) return [[{ id: 8, atencion_clinica_id: 4, paciente_id: 1, odontologo_id: 2, plan_padre_id: null, version: 1, estado: 'propuesto', es_actual: 1, activo: 1 }]];
      if (sql.includes('INSERT INTO Usuario')) return [{ insertId: 50 }];
      if (sql.includes('INSERT INTO Odontologo')) return [{ insertId: 2 }];
      if (sql.includes('INSERT INTO Consultorio_sillon')) return [{ insertId: 1 }];
      if (sql.includes('INSERT INTO Paciente')) return [{ insertId: 1 }];
      if (sql.includes('INSERT INTO Bloqueo_horario')) return [{ insertId: 30 }];
      if (sql.includes('INSERT INTO Cita')) return [{ insertId: 20 }];
      if (sql.includes('INSERT INTO Atencion_clinica')) return [{ insertId: 4 }];
      if (sql.includes('INSERT INTO Plan_tratamiento')) return [{ insertId: 8 }];
      if (sql.includes('INSERT INTO Consentimiento_informado')) return [{ insertId: 9 }];
      if (sql.includes('INSERT INTO Procedimiento_clinico')) return [{ insertId: 12 }];
      if (sql.includes('INSERT INTO Alta_clinica')) return [{ insertId: 15 }];
      if (sql.includes('UPDATE ')) return [{ affectedRows: 1 }];
      if (sql.includes('INSERT INTO Auditoria_Log')) {
        auditedEntities.push(sql);
        return [{ affectedRows: 1 }];
      }
      assert.fail(`Unexpected SQL in PB19 scenario test: ${sql}`);
    },
    async commit() {},
    async rollback() {},
    release() {}
  });

  try {
    await callback(auditedEntities);
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
  }
}

test('PB19 Scenario 1 (admin): manages clinic, views reports, and cannot access clinical endpoints', async () => {
  const server = buildIntegratedApp().listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${createToken('admin')}`, Connection: 'close' };

  try {
    await withIntegratedStubs(async (audited) => {
      assert.equal((await fetch(`${baseUrl}/chairs`, { method: 'POST', headers, body: JSON.stringify({ codigo: 'S-01', nombre: 'Sillón 1' }) })).status, 201);
      const reportRes = await fetch(`${baseUrl}/reports`, { headers });
      assert.equal(reportRes.status, 200);
      const reportData = await reportRes.json();
      assert.ok(Array.isArray(reportData.atenciones_por_periodo));
      assert.ok(Array.isArray(reportData.planes_por_estado));
      assert.ok(Array.isArray(reportData.tratamientos_mas_frecuentes));
      assert.ok(Array.isArray(reportData.citas_por_estado));

      const histRes = await fetch(`${baseUrl}/history/patient/1`, { headers });
      assert.equal(histRes.status, 200);
      const histData = await histRes.json();
      assert.equal(histData.clinical_access, false);
      assert.equal(histData.summary.total_atenciones, 3);

      assert.equal((await fetch(`${baseUrl}/treatment-plans`, { headers })).status, 403);
      assert.equal((await fetch(`${baseUrl}/consents`, { headers })).status, 403);
      assert.equal((await fetch(`${baseUrl}/procedures`, { headers })).status, 403);
      assert.ok(audited.length >= 1);
    });
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test('PB19 Scenario 2 (asistente): runs admission, blocks, appointments, status change, and non-clinical history', async () => {
  const server = buildIntegratedApp().listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${createToken('asistente')}`, Connection: 'close' };

  try {
    await withIntegratedStubs(async (audited) => {
      assert.equal((await fetch(`${baseUrl}/pacientes/dni/71234567`, { headers })).status, 200);
      assert.equal((await fetch(`${baseUrl}/blocks`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ consultorio_id: 1, inicio: '2027-03-01T08:00', fin: '2027-03-01T09:00', motivo: 'Mantenimiento' })
      })).status, 201);
      assert.equal((await fetch(`${baseUrl}/appointments`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ paciente_id: 1, odontologo_id: 2, consultorio_id: 1, inicio: '2027-03-01T10:00', fin: '2027-03-01T10:30' })
      })).status, 201);
      assert.equal((await fetch(`${baseUrl}/appointments/20/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ estado: 'confirmada' })
      })).status, 200);

      const histRes = await fetch(`${baseUrl}/history/patient/1`, { headers });
      assert.equal(histRes.status, 200);
      const histData = await histRes.json();
      assert.equal(histData.access_level, 'admision');
      assert.equal(histData.clinical_access, false);
      assert.equal(histData.attentions.length, 0);

      assert.equal((await fetch(`${baseUrl}/reports`, { headers })).status, 403);
      assert.equal((await fetch(`${baseUrl}/treatment-plans`, { headers })).status, 403);
      assert.ok(audited.length >= 3);
    });
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test('PB19 Scenario 3 (odontologo): executes full clinical workflow (PB05, PB10, PB09, PB08, PB06, PB12, PB07)', async () => {
  const server = buildIntegratedApp().listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${createToken('odontologo')}`, Connection: 'close' };

  try {
    await withIntegratedStubs(async (audited) => {
      assert.equal((await fetch(`${baseUrl}/treatment-plans`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ paciente_id: 1, diagnostico: 'Caries oclusal', plan_propuesto: 'Resina compuesta' })
      })).status, 201);

      assert.equal((await fetch(`${baseUrl}/treatment-plans/8/versions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ diagnostico: 'Caries profunda', plan_propuesto: 'Base cavitaria + resina' })
      })).status, 201);

      assert.equal((await fetch(`${baseUrl}/treatment-plans/8/decision`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ decision: 'aceptado', comentario: 'Paciente acepta plan v2' })
      })).status, 200);

      assert.equal((await fetch(`${baseUrl}/consents`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ plan_tratamiento_id: 8, estado: 'aceptado', observaciones: 'Firmado' })
      })).status, 201);

      assert.equal((await fetch(`${baseUrl}/procedures`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ atencion_clinica_id: 4, plan_tratamiento_id: 8, procedimiento: 'Restauración con resina', observaciones: 'Sin complicaciones' })
      })).status, 201);

      assert.equal((await fetch(`${baseUrl}/continuity/next-appointment`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ paciente_id: 1, consultorio_id: 1, inicio: '2027-03-10T11:00', fin: '2027-03-10T11:30' })
      })).status, 201);

      assert.equal((await fetch(`${baseUrl}/continuity/discharge`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ paciente_id: 1, plan_tratamiento_id: 8, motivo_alta: 'Tratamiento finalizado' })
      })).status, 201);

      const histRes = await fetch(`${baseUrl}/history/patient/1`, { headers });
      assert.equal(histRes.status, 200);
      const histData = await histRes.json();
      assert.equal(histData.access_level, 'clinico');
      assert.equal(histData.clinical_access, true);
      assert.equal(histData.attentions.length, 1);

      assert.equal((await fetch(`${baseUrl}/reports`, { headers })).status, 403);
      assert.equal((await fetch(`${baseUrl}/patients`, { headers })).status, 403);
      assert.ok(audited.length >= 7);
    });
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test('PB19 Scenario 4 (security): blocks unauthenticated requests (401) and paciente role (403)', async () => {
  const server = buildIntegratedApp().listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const patientHeaders = { Authorization: `Bearer ${createToken('paciente')}`, Connection: 'close' };
  const protectedPaths = [
    '/patients',
    '/appointments',
    '/blocks',
    '/treatment-plans',
    '/consents',
    '/procedures',
    '/history/patient/1',
    '/continuity/options',
    '/reports'
  ];

  try {
    for (const path of protectedPaths) {
      assert.equal((await fetch(`${baseUrl}${path}`, { headers: { Connection: 'close' } })).status, 401);
      assert.equal((await fetch(`${baseUrl}${path}`, { headers: patientHeaders })).status, 403);
    }
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});
