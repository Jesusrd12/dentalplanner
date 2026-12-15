require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-treatment-plans-only';

const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');
const { validateTreatmentPlanInput } = require('../src/controllers/treatmentPlanController');
const treatmentPlanRoutes = require('../src/routes/treatmentPlanRoutes');

function createToken(role, subject = '42') {
  return jwt.sign(
    { role },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', subject, expiresIn: '5m' }
  );
}

test('validateTreatmentPlanInput validates required diagnostic and plan fields', () => {
  assert.match(validateTreatmentPlanInput(null).error, /objeto/);
  assert.match(validateTreatmentPlanInput({ diagnostico: 'Caries', plan_propuesto: 'Resina' }).error, /paciente/);
  assert.match(
    validateTreatmentPlanInput({ paciente_id: 1, diagnostico: '   ', plan_propuesto: 'Resina' }).error,
    /diagnóstico/
  );
  assert.match(
    validateTreatmentPlanInput({ paciente_id: 1, diagnostico: 'Caries', plan_propuesto: '' }).error,
    /plan de tratamiento/
  );
  assert.match(
    validateTreatmentPlanInput({
      paciente_id: 1,
      atencion_clinica_id: 'abc',
      diagnostico: 'Caries',
      plan_propuesto: 'Resina'
    }).error,
    /atención clínica/
  );

  const valid = validateTreatmentPlanInput({
    paciente_id: '5',
    diagnostico: '  Caries oclusal pieza 16  ',
    plan_propuesto: '  Restauración con resina compuesta  ',
    observaciones: '  Control en 7 días  '
  });
  assert.deepEqual(valid.value, {
    pacienteId: 5,
    atencionClinicaId: null,
    diagnostico: 'Caries oclusal pieza 16',
    planPropuesto: 'Restauración con resina compuesta',
    observaciones: 'Control en 7 días'
  });
});

test('treatment plan endpoints enforce odontologist role and persist plans with audit log', async () => {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const auditInserts = [];
  let committed = false;

  pool.execute = async (sql) => {
    if (sql.includes('FROM Plan_tratamiento')) {
      return [[{
        id: 10,
        atencion_clinica_id: 3,
        paciente_id: 1,
        odontologo_id: 2,
        diagnostico: 'Gingivitis leve',
        plan_propuesto: 'Profilaxis dental',
        estado: 'propuesto',
        version: 1,
        observaciones: null,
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
      if (sql.includes('FROM Paciente')) {
        return [[{ id: params[0], dni: '12345678', activo: 1 }]];
      }
      if (sql.includes('FROM Historia_clinica')) {
        return [[]];
      }
      if (sql.includes('INSERT INTO Historia_clinica')) {
        return [{ insertId: 11 }];
      }
      if (sql.includes('INSERT INTO Atencion_clinica')) {
        return [{ insertId: 22 }];
      }
      if (sql.includes('INSERT INTO Plan_tratamiento')) {
        return [{ insertId: 33 }];
      }
      if (sql.includes('INSERT INTO Auditoria_Log')) {
        auditInserts.push(params);
        return [{ affectedRows: 1 }];
      }
      assert.fail(`Unexpected SQL query in treatment plan test: ${sql}`);
    },
    async commit() {
      committed = true;
    },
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
    assert.equal(listData[0].diagnostico, 'Gingivitis leve');

    const createRes = await request('/', {
      role: 'odontologo',
      method: 'POST',
      body: {
        paciente_id: 1,
        diagnostico: 'Caries oclusal pieza 16',
        plan_propuesto: 'Restauración con resina compuesta',
        observaciones: 'Explicar opciones al paciente'
      }
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.id, 33);
    assert.equal(created.atencion_clinica_id, 22);
    assert.equal(created.estado, 'propuesto');
    assert.equal(committed, true);
    assert.equal(auditInserts.length, 1);
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
