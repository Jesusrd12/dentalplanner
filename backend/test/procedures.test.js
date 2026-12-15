require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-procedures-only';

const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');
const { validateProcedureInput } = require('../src/controllers/procedureController');
const procedureRoutes = require('../src/routes/procedureRoutes');

function createToken(role, subject = '42') {
  return jwt.sign(
    { role },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', subject, expiresIn: '5m' }
  );
}

test('validateProcedureInput validates required clinical procedure fields', () => {
  assert.match(validateProcedureInput(null).error, /objeto/);
  assert.match(validateProcedureInput({ procedimiento: 'Profilaxis' }).error, /atención clínica/);
  assert.match(
    validateProcedureInput({ atencion_clinica_id: 1, procedimiento: '   ' }).error,
    /procedimiento/
  );
  assert.match(
    validateProcedureInput({
      atencion_clinica_id: 1,
      plan_tratamiento_id: 'x',
      procedimiento: 'Profilaxis'
    }).error,
    /plan de tratamiento/
  );
  assert.match(
    validateProcedureInput({
      atencion_clinica_id: 1,
      procedimiento: 'Profilaxis',
      fecha_procedimiento: 'fecha-invalida'
    }).error,
    /fecha del procedimiento/
  );

  const valid = validateProcedureInput({
    atencion_clinica_id: '4',
    plan_tratamiento_id: '7',
    procedimiento: '  Restauración con resina pieza 16  ',
    detalle: '  Aislamiento relativo y fotocurado  ',
    observaciones: '  Paciente toleró bien el procedimiento  '
  });
  assert.deepEqual(valid.value, {
    atencionClinicaId: 4,
    planTratamientoId: 7,
    procedimiento: 'Restauración con resina pieza 16',
    fechaProcedimiento: null,
    detalle: 'Aislamiento relativo y fotocurado',
    observaciones: 'Paciente toleró bien el procedimiento'
  });
});

test('procedure endpoints enforce odontologist role, validate ownership, and audit creation', async () => {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const auditInserts = [];
  let committed = false;

  pool.execute = async (sql) => {
    if (sql.includes('FROM Procedimiento_clinico')) {
      return [[{
        id: 15,
        atencion_clinica_id: 4,
        plan_tratamiento_id: 7,
        odontologo_id: 2,
        fecha_procedimiento: '2026-12-14 15:00:00',
        procedimiento: 'Profilaxis dental',
        detalle: 'Limpieza ultrasónica',
        observaciones: 'Sin sangrado',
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
      if (sql.includes('FROM Atencion_clinica')) {
        return [[{ id: params[0], paciente_id: 1, odontologo_id: 2, activo: 1 }]];
      }
      if (sql.includes('FROM Plan_tratamiento')) {
        const patientId = Number(params[0]) === 99 ? 999 : 1;
        return [[{ id: params[0], paciente_id: patientId, odontologo_id: 2, activo: 1 }]];
      }
      if (sql.includes('INSERT INTO Procedimiento_clinico')) {
        return [{ insertId: 44 }];
      }
      if (sql.includes('INSERT INTO Auditoria_Log')) {
        auditInserts.push(params);
        return [{ affectedRows: 1 }];
      }
      assert.fail(`Unexpected SQL query in procedure test: ${sql}`);
    },
    async commit() {
      committed = true;
    },
    async rollback() {},
    release() {}
  });

  const app = express();
  app.use(express.json());
  app.use('/api/procedures', procedureRoutes);
  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/procedures`;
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
    assert.equal(listData[0].procedimiento, 'Profilaxis dental');

    const mismatchRes = await request('/', {
      role: 'odontologo',
      method: 'POST',
      body: {
        atencion_clinica_id: 4,
        plan_tratamiento_id: 99,
        procedimiento: 'Restauración'
      }
    });
    assert.equal(mismatchRes.status, 409);

    const createRes = await request('/', {
      role: 'odontologo',
      method: 'POST',
      body: {
        atencion_clinica_id: 4,
        plan_tratamiento_id: 7,
        procedimiento: 'Restauración con resina pieza 16',
        detalle: 'Resina fotopolimerizable A2',
        observaciones: 'Control en 7 días'
      }
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.id, 44);
    assert.equal(created.atencion_clinica_id, 4);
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
