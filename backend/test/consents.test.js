require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-consents-only';

const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');
const { validateConsentInput } = require('../src/controllers/consentController');
const consentRoutes = require('../src/routes/consentRoutes');

function createToken(role, subject = '42') {
  return jwt.sign(
    { role },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', subject, expiresIn: '5m' }
  );
}

test('validateConsentInput validates plan, allowed states, and decision date', () => {
  assert.match(validateConsentInput(null).error, /objeto/);
  assert.match(validateConsentInput({ estado: 'aceptado' }).error, /plan de tratamiento/);
  assert.match(
    validateConsentInput({ plan_tratamiento_id: 1, estado: 'aprobado' }).error,
    /propuesto, aceptado o rechazado/
  );
  assert.match(
    validateConsentInput({
      plan_tratamiento_id: 1,
      estado: 'aceptado',
      fecha_decision: '2026/99/99'
    }).error,
    /fecha de decisión/
  );

  const valid = validateConsentInput({
    plan_tratamiento_id: '7',
    estado: '  ACEPTADO ',
    fecha_decision: '2026-12-14T16:30',
    observaciones: '  Paciente comprende riesgos y alternativas  '
  });
  assert.deepEqual(valid.value, {
    planTratamientoId: 7,
    estado: 'aceptado',
    fechaDecision: '2026-12-14 16:30:00',
    observaciones: 'Paciente comprende riesgos y alternativas'
  });
});

test('consent endpoints enforce odontologist role, ownership, plan sync, and audit log', async () => {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const auditInserts = [];
  const planUpdates = [];
  let committed = false;

  pool.execute = async (sql) => {
    if (sql.includes('FROM Consentimiento_informado')) {
      return [[{
        id: 21,
        plan_tratamiento_id: 7,
        estado: 'aceptado',
        fecha_decision: '2026-12-14 16:30:00',
        observaciones: 'Aceptado verbalmente y firmado',
        diagnostico: 'Caries oclusal pieza 16',
        plan_propuesto: 'Restauración con resina',
        version: 1,
        paciente_dni: '12345678',
        paciente: 'Ana Pérez'
      }]];
    }
    return [[]];
  };

  pool.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql, params = []) {
      if (sql.includes('FROM Odontologo')) {
        return [[{ id: 2, activo: 1, usuario_activo: 1, rol_activo: 1 }]];
      }
      if (sql.includes('FROM Plan_tratamiento')) {
        const ownerId = Number(params[0]) === 99 ? 999 : 2;
        return [[{ id: params[0], paciente_id: 1, odontologo_id: ownerId, estado: 'propuesto', activo: 1 }]];
      }
      if (sql.includes('INSERT INTO Consentimiento_informado')) {
        return [{ insertId: 55 }];
      }
      if (sql.includes('UPDATE Plan_tratamiento')) {
        planUpdates.push(params);
        return [{ affectedRows: 1 }];
      }
      if (sql.includes('INSERT INTO Auditoria_Log')) {
        auditInserts.push(params);
        return [{ affectedRows: 1 }];
      }
      assert.fail(`Unexpected SQL query in consent test: ${sql}`);
    },
    async commit() {
      committed = true;
    },
    async rollback() {},
    release() {}
  });

  const app = express();
  app.use(express.json());
  app.use('/api/consents', consentRoutes);
  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/consents`;
  async function request(path, { role, method = 'GET', body } = {}) {
    return fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Connection: 'close',
        ...(role ? { Authorization: `Bearer ${createToken(role)}` } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
  }

  try {
    assert.equal((await request('/')).status, 401);
    assert.equal((await request('/', { role: 'admin' })).status, 403);
    assert.equal((await request('/', { role: 'asistente' })).status, 403);
    assert.equal((await request('/', { role: 'paciente' })).status, 403);

    const listRes = await request('/', { role: 'odontologo' });
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.length, 1);
    assert.equal(listData[0].estado, 'aceptado');

    const forbiddenPlanRes = await request('/', {
      role: 'odontologo',
      method: 'POST',
      body: {
        plan_tratamiento_id: 99,
        estado: 'aceptado'
      }
    });
    assert.equal(forbiddenPlanRes.status, 403);

    const createRes = await request('/', {
      role: 'odontologo',
      method: 'POST',
      body: {
        plan_tratamiento_id: 7,
        estado: 'aceptado',
        fecha_decision: '2026-12-14T16:30',
        observaciones: 'Paciente acepta el plan propuesto'
      }
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.id, 55);
    assert.equal(created.estado, 'aceptado');
    assert.equal(committed, true);
    assert.equal(planUpdates.length, 1);
    assert.deepEqual(planUpdates[0], ['aceptado', '42', 7]);
    assert.equal(auditInserts.length, 1);
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
