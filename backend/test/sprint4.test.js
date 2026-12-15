require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-sprint4-only';

const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');
const {
  validatePlanDecisionInput,
  validatePlanVersionInput
} = require('../src/controllers/treatmentPlanController');
const treatmentPlanRoutes = require('../src/routes/treatmentPlanRoutes');
const historyRoutes = require('../src/routes/historyRoutes');

function createToken(role, subject = '42') {
  return jwt.sign(
    { role },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', subject, expiresIn: '5m' }
  );
}

test('PB09 and PB10 validators enforce decision comment and version fields', () => {
  assert.match(validatePlanDecisionInput({ decision: 'otro', comentario: 'ok' }).error, /aceptado o rechazado/);
  assert.match(validatePlanDecisionInput({ decision: 'aceptado', comentario: '   ' }).error, /comentario/);
  assert.deepEqual(
    validatePlanDecisionInput({ decision: 'RECHAZADO', comentario: '  Prefiere esperar  ' }).value,
    { decision: 'rechazado', comentario: 'Prefiere esperar' }
  );

  assert.match(validatePlanVersionInput({ diagnostico: '', plan_propuesto: 'X' }).error, /diagnóstico/);
  assert.match(validatePlanVersionInput({ diagnostico: 'X', plan_propuesto: '' }).error, /plan de tratamiento/);
  assert.deepEqual(
    validatePlanVersionInput({
      diagnostico: '  Pulpitis irreversible  ',
      plan_propuesto: '  Endodoncia pieza 16  ',
      observaciones: '  Cambio tras radiografía  '
    }).value,
    {
      diagnostico: 'Pulpitis irreversible',
      planPropuesto: 'Endodoncia pieza 16',
      observaciones: 'Cambio tras radiografía'
    }
  );
});

test('PB09 pending plans and patient decision update plan, consent, and audit log', async () => {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const queries = [];
  let committed = false;

  pool.execute = async (sql) => {
    if (sql.includes("pt.estado = 'propuesto'")) {
      return [[{
        id: 12,
        paciente_id: 1,
        paciente_dni: '12345678',
        paciente: 'Ana Pérez',
        diagnostico: 'Caries',
        plan_propuesto: 'Resina',
        estado: 'propuesto',
        version: 1,
        es_actual: 1
      }]];
    }
    return [[]];
  };

  pool.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql, params = []) {
      queries.push({ sql, params });
      if (sql.includes('FROM Odontologo')) {
        return [[{ id: 2, activo: 1, usuario_activo: 1, rol_activo: 1 }]];
      }
      if (sql.includes('FROM Plan_tratamiento')) {
        return [[{ id: 12, paciente_id: 1, odontologo_id: 2, estado: 'propuesto', es_actual: 1, activo: 1 }]];
      }
      if (sql.includes('UPDATE Plan_tratamiento')) return [{ affectedRows: 1 }];
      if (sql.includes('INSERT INTO Consentimiento_informado')) return [{ insertId: 77 }];
      if (sql.includes('INSERT INTO Auditoria_Log')) return [{ affectedRows: 1 }];
      assert.fail(`Unexpected SQL in PB09 test: ${sql}`);
    },
    async commit() { committed = true; },
    async rollback() {},
    release() {}
  });

  const app = express();
  app.use(express.json());
  app.use('/api/treatment-plans', treatmentPlanRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/treatment-plans`;
  try {
    const pendingRes = await fetch(`${baseUrl}/pending`, {
      headers: { Authorization: `Bearer ${createToken('odontologo')}`, Connection: 'close' }
    });
    assert.equal(pendingRes.status, 200);
    const pending = await pendingRes.json();
    assert.equal(pending.length, 1);
    assert.equal(pending[0].estado, 'propuesto');

    const decisionRes = await fetch(`${baseUrl}/12/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${createToken('odontologo')}`,
        Connection: 'close'
      },
      body: JSON.stringify({ decision: 'aceptado', comentario: 'Paciente acepta iniciar mañana' })
    });
    assert.equal(decisionRes.status, 200);
    const decisionData = await decisionRes.json();
    assert.equal(decisionData.estado, 'aceptado');
    assert.equal(decisionData.consentimiento_id, 77);
    assert.equal(committed, true);
    assert.ok(queries.some((q) => q.sql.includes('INSERT INTO Consentimiento_informado')));
    assert.ok(queries.some((q) => q.sql.includes('INSERT INTO Auditoria_Log')));
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test('PB10 creates a new treatment plan version while preserving prior versions', async () => {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  let committed = false;

  pool.execute = async (sql) => {
    if (sql.includes('WHERE pt.id = ? AND pt.activo = 1')) {
      return [[{ id: 12, plan_padre_id: null, odontologo_id: 2 }]];
    }
    if (sql.includes('WHERE (pt.id = ? OR pt.plan_padre_id = ?)')) {
      return [[
        { id: 15, plan_padre_id: 12, version: 2, es_actual: 1, estado: 'propuesto', diagnostico: 'Pulpitis', plan_propuesto: 'Endodoncia' },
        { id: 12, plan_padre_id: null, version: 1, es_actual: 0, estado: 'propuesto', diagnostico: 'Caries', plan_propuesto: 'Resina' }
      ]];
    }
    return [[]];
  };

  pool.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql) {
      if (sql.includes('FROM Odontologo')) {
        return [[{ id: 2, activo: 1, usuario_activo: 1, rol_activo: 1 }]];
      }
      if (sql.includes('SELECT id, atencion_clinica_id')) {
        return [[{ id: 12, atencion_clinica_id: 5, paciente_id: 1, odontologo_id: 2, plan_padre_id: null, version: 1, activo: 1 }]];
      }
      if (sql.includes('MAX(version)')) {
        return [[{ max_version: 1 }]];
      }
      if (sql.includes('SET es_actual = 0')) return [{ affectedRows: 1 }];
      if (sql.includes('INSERT INTO Plan_tratamiento')) return [{ insertId: 15 }];
      if (sql.includes('INSERT INTO Auditoria_Log')) return [{ affectedRows: 1 }];
      assert.fail(`Unexpected SQL in PB10 test: ${sql}`);
    },
    async commit() { committed = true; },
    async rollback() {},
    release() {}
  });

  const app = express();
  app.use(express.json());
  app.use('/api/treatment-plans', treatmentPlanRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/treatment-plans`;
  try {
    const createVersionRes = await fetch(`${baseUrl}/12/versions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${createToken('odontologo')}`,
        Connection: 'close'
      },
      body: JSON.stringify({
        diagnostico: 'Pulpitis irreversible pieza 16',
        plan_propuesto: 'Endodoncia + restauración',
        observaciones: 'Ajuste por evaluación clínica'
      })
    });
    assert.equal(createVersionRes.status, 201);
    const created = await createVersionRes.json();
    assert.equal(created.id, 15);
    assert.equal(created.version, 2);
    assert.equal(created.plan_padre_id, 12);
    assert.equal(committed, true);

    const historyRes = await fetch(`${baseUrl}/12/versions`, {
      headers: { Authorization: `Bearer ${createToken('odontologo')}`, Connection: 'close' }
    });
    assert.equal(historyRes.status, 200);
    const versions = await historyRes.json();
    assert.equal(versions.length, 2);
    assert.equal(versions[0].version, 2);
    assert.equal(versions[1].version, 1);
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test('PB07 patient history enforces role-based clinical visibility', async () => {
  const originalExecute = pool.execute;

  pool.execute = async (sql) => {
    if (sql.includes('FROM Paciente')) {
      return [[{ id: 1, dni: '12345678', nombres: 'Ana', apellidos: 'Pérez', telefono: null, email: 'ana@test.com', fecha_nacimiento: null }]];
    }
    if (sql.includes('FROM Cita')) {
      return [[{ id: 1, inicio: '2026-12-15 10:00:00', fin: '2026-12-15 10:30:00', estado: 'programada', motivo: 'Control', odontologo: 'Dr. Demo', consultorio: 'Sillón 1' }]];
    }
    if (sql.includes('AS total_atenciones')) {
      return [[{ total_atenciones: 2, total_planes: 1, planes_pendientes: 1, total_procedimientos: 1 }]];
    }
    if (sql.includes('FROM Historia_clinica')) {
      return [[{ id: 1, numero_historia: 'HC-12345678' }]];
    }
    if (sql.includes('FROM Atencion_clinica')) {
      return [[{ id: 5, fecha_atencion: '2026-12-14 11:00:00', motivo_consulta: 'Dolor', anamnesis: 'Dolor molar', examen_bucal: 'Caries', odontologo: 'Dr. Demo' }]];
    }
    if (sql.includes('FROM Plan_tratamiento')) {
      return [[{ id: 12, diagnostico: 'Caries', plan_propuesto: 'Resina', estado: 'propuesto', version: 1, es_actual: 1, odontologo: 'Dr. Demo' }]];
    }
    if (sql.includes('FROM Consentimiento_informado')) {
      return [[{ id: 3, plan_tratamiento_id: 12, estado: 'propuesto', version: 1 }]];
    }
    if (sql.includes('FROM Procedimiento_clinico')) {
      return [[{ id: 8, atencion_clinica_id: 5, procedimiento: 'Profilaxis', odontologo: 'Dr. Demo' }]];
    }
    return [[]];
  };

  const app = express();
  app.use('/api/history', historyRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/history`;
  try {
    assert.equal((await fetch(`${baseUrl}/patient/1`, { headers: { Connection: 'close' } })).status, 401);
    assert.equal((await fetch(`${baseUrl}/patient/1`, {
      headers: { Authorization: `Bearer ${createToken('paciente')}`, Connection: 'close' }
    })).status, 403);

    const assistantRes = await fetch(`${baseUrl}/patient/1`, {
      headers: { Authorization: `Bearer ${createToken('asistente')}`, Connection: 'close' }
    });
    assert.equal(assistantRes.status, 200);
    const assistantData = await assistantRes.json();
    assert.equal(assistantData.access_level, 'admision');
    assert.equal(assistantData.clinical_access, false);
    assert.equal(assistantData.appointments.length, 1);
    assert.equal(assistantData.attentions.length, 0);
    assert.equal(assistantData.treatment_plans.length, 0);

    const adminRes = await fetch(`${baseUrl}/patient/1`, {
      headers: { Authorization: `Bearer ${createToken('admin')}`, Connection: 'close' }
    });
    assert.equal(adminRes.status, 200);
    const adminData = await adminRes.json();
    assert.equal(adminData.access_level, 'admin');
    assert.equal(adminData.clinical_access, false);
    assert.equal(adminData.summary.total_atenciones, 2);

    const odontoRes = await fetch(`${baseUrl}/patient/1`, {
      headers: { Authorization: `Bearer ${createToken('odontologo')}`, Connection: 'close' }
    });
    assert.equal(odontoRes.status, 200);
    const odontoData = await odontoRes.json();
    assert.equal(odontoData.access_level, 'clinico');
    assert.equal(odontoData.clinical_access, true);
    assert.equal(odontoData.attentions.length, 1);
    assert.equal(odontoData.treatment_plans.length, 1);
    assert.equal(odontoData.procedures.length, 1);
  } finally {
    pool.execute = originalExecute;
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});
