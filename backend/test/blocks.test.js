require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-blocks-only';

const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');
const blockRoutes = require('../src/routes/blockRoutes');

const validBlock = {
  consultorio_id: 17,
  inicio: '2027-01-02T10:00',
  fin: '2027-01-02T11:00',
  motivo: 'Mantenimiento preventivo'
};

async function withBlockApp(callback) {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const statements = [];
  let conflict = null;
  let chairState = 'active';
  let existingBlockState = 'active';
  let commits = 0;
  let rollbacks = 0;

  pool.execute = async (sql, params = []) => {
    statements.push({ sql, params });
    if (sql.includes('FROM Bloqueo_horario')) {
      return sql.includes('AND b.activo = 1')
        ? [[{
          id: 101,
          consultorio_id: 17,
          consultorio_codigo: 'S1',
          consultorio: 'Sillón 1',
          inicio: '2027-01-02 10:00:00',
          fin: '2027-01-02 11:00:00',
          motivo: 'Mantenimiento',
          activo: 1
        }]]
        : [[
          { id: 101, consultorio_id: 17, consultorio_codigo: 'S1', consultorio: 'Sillón 1', activo: 1 },
          { id: 100, consultorio_id: 17, consultorio_codigo: 'S1', consultorio: 'Sillón 1', activo: 0 }
        ]];
    }
    assert.fail(`Unexpected pool query: ${sql}`);
  };
  pool.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql, params = []) {
      statements.push({ sql, params });
      if (sql.includes('FROM Consultorio_sillon')) {
        if (chairState === 'missing') return [[]];
        return [[{ id: params[0], activo: chairState === 'active' ? 1 : 0 }]];
      }
      if (sql.includes('FROM Bloqueo_horario')) {
        if (sql.includes('SELECT id, consultorio_id, activo')) {
          if (existingBlockState === 'missing') return [[]];
          return [[{
            id: params[0],
            consultorio_id: 17,
            activo: existingBlockState === 'active' ? 1 : 0
          }]];
        }
        return conflict === 'block' ? [[{ id: 89 }]] : [[]];
      }
      if (sql.includes('FROM Cita')) {
        return conflict === 'appointment' ? [[{ id: 90 }]] : [[]];
      }
      if (sql.includes('INSERT INTO Bloqueo_horario')) return [{ insertId: 101 }];
      if (sql.includes('UPDATE Bloqueo_horario')) return [{ affectedRows: 1 }];
      if (sql.includes('INSERT INTO Auditoria_Log')) return [{ affectedRows: 1 }];
      assert.fail(`Unexpected transaction query: ${sql}`);
    },
    async commit() { commits += 1; },
    async rollback() { rollbacks += 1; },
    release() {}
  });

  const app = express();
  app.use(express.json());
  app.use('/api/blocks', blockRoutes);
  app.use('/api/bloqueos', blockRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  function createToken(role) {
    return jwt.sign(
      { role },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', subject: '42', expiresIn: '5m' }
    );
  }

  async function request(path, { role, method = 'GET', body } = {}) {
    return fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method,
      headers: {
        Connection: 'close',
        'Content-Type': 'application/json',
        ...(role ? { Authorization: `Bearer ${createToken(role)}` } : {})
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  }

  try {
    await callback({
      request,
      statements,
      setConflict(value) { conflict = value; },
      setChairState(value) { chairState = value; },
      setExistingBlockState(value) { existingBlockState = value; },
      get commits() { return commits; },
      get rollbacks() { return rollbacks; }
    });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
  }
}

test('block listing and creation enforce JWT roles and record the actor transactionally', async () => {
  await withBlockApp(async (state) => {
    const { request, statements } = state;
    assert.equal((await request('/blocks')).status, 401);
    assert.equal((await request('/blocks', { role: 'paciente' })).status, 403);

    const dentistList = await request('/blocks', { role: 'odontologo' });
    assert.equal(dentistList.status, 200);
    assert.equal((await dentistList.json()).length, 1);
    assert.match(statements.find(({ sql }) => sql.includes('FROM Bloqueo_horario')).sql, /AND b\.activo = 1/);

    for (const role of ['admin', 'asistente']) {
      assert.equal((await request('/blocks', { role })).status, 200);
    }

    const forbiddenCreate = await request('/blocks', {
      role: 'odontologo',
      method: 'POST',
      body: validBlock
    });
    assert.equal(forbiddenCreate.status, 403);

    const created = await request('/bloqueos', {
      role: 'asistente',
      method: 'POST',
      body: validBlock
    });
    assert.equal(created.status, 201);
    assert.deepEqual(await created.json(), {
      id: 101,
      message: 'Bloqueo de mantenimiento creado.'
    });

    const insert = statements.find(({ sql }) => sql.includes('INSERT INTO Bloqueo_horario'));
    assert.deepEqual(insert.params, [
      17,
      '42',
      '2027-01-02 10:00:00',
      '2027-01-02 11:00:00',
      'Mantenimiento preventivo'
    ]);
    const audit = statements.find(({ sql }) => sql.includes('INSERT INTO Auditoria_Log'));
    assert.equal(audit.params[0], '42');
    assert.equal(audit.params[1], 101);
    assert.equal(state.commits, 1);
  });
});

test('block creation rejects invalid interval, missing reason, and invalid sillón', async () => {
  await withBlockApp(async ({ request }) => {
    const invalidInterval = await request('/blocks', {
      role: 'admin',
      method: 'POST',
      body: { ...validBlock, fin: validBlock.inicio }
    });
    assert.equal(invalidInterval.status, 400);

    const invalidDate = await request('/blocks', {
      role: 'admin',
      method: 'POST',
      body: { ...validBlock, inicio: '2027-02-30T10:00' }
    });
    assert.equal(invalidDate.status, 400);

    const missingChair = await request('/blocks', {
      role: 'admin',
      method: 'POST',
      body: { ...validBlock, consultorio_id: null }
    });
    assert.equal(missingChair.status, 400);

    const missingReason = await request('/blocks', {
      role: 'admin',
      method: 'POST',
      body: { ...validBlock, motivo: ' ' }
    });
    assert.equal(missingReason.status, 400);
  });

  await withBlockApp(async (state) => {
    state.setChairState('missing');
    const missing = await state.request('/blocks', {
      role: 'admin',
      method: 'POST',
      body: validBlock
    });
    assert.equal(missing.status, 404);
  });

  await withBlockApp(async (state) => {
    state.setChairState('inactive');
    const inactive = await state.request('/blocks', {
      role: 'admin',
      method: 'POST',
      body: validBlock
    });
    assert.equal(inactive.status, 409);
  });
});

test('block creation rejects overlap with another block or an active appointment', async () => {
  await withBlockApp(async (state) => {
    state.setConflict('block');
    const blockConflict = await state.request('/blocks', {
      role: 'admin',
      method: 'POST',
      body: validBlock
    });
    assert.equal(blockConflict.status, 409);
    assert.match((await blockConflict.json()).error, /bloqueo/);
    assert.equal(state.rollbacks, 1);
  });

  await withBlockApp(async (state) => {
    state.setConflict('appointment');
    const appointmentConflict = await state.request('/blocks', {
      role: 'admin',
      method: 'POST',
      body: validBlock
    });
    assert.equal(appointmentConflict.status, 409);
    assert.match((await appointmentConflict.json()).error, /cita/);
    assert.equal(state.rollbacks, 1);
  });
});

test('block deactivation is authenticated, role-limited, and audited in its transaction', async () => {
  await withBlockApp(async (state) => {
    const { request, statements } = state;
    assert.equal((await request('/blocks/101/cancel', { method: 'PATCH' })).status, 401);
    assert.equal((await request('/blocks/101/cancel', {
      role: 'odontologo',
      method: 'PATCH'
    })).status, 403);

    const invalidId = await request('/blocks/abc/cancel', {
      role: 'admin',
      method: 'PATCH'
    });
    assert.equal(invalidId.status, 400);

    const cancelled = await request('/blocks/101/cancel', {
      role: 'admin',
      method: 'PATCH'
    });
    assert.equal(cancelled.status, 200);
    assert.ok(statements.some(({ sql }) => sql.includes('UPDATE Bloqueo_horario SET activo = 0')));
    const audit = statements.find(({ sql }) => sql.includes('INSERT INTO Auditoria_Log'));
    assert.deepEqual(audit.params.slice(0, 2), ['42', 101]);
    assert.equal(state.commits, 1);
  });
});
