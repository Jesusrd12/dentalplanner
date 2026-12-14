require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-appointments-only';

const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');
const appointmentRoutes = require('../src/routes/appointmentRoutes');

const validAppointment = {
  paciente_id: 7,
  odontologo_id: 8,
  consultorio_id: 9,
  inicio: '2027-01-02T10:00',
  fin: '2027-01-02T10:30'
};

async function withAppointmentApp(callback) {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const statements = [];
  let conflict = null;
  let patientState = 'active';
  let odontologistState = 'active';
  let chairState = 'active';
  let commits = 0;
  let rollbacks = 0;

  pool.execute = async (sql, params = []) => {
    statements.push({ sql, params });
    if (sql.includes('FROM Cita')) return [[]];
    assert.fail(`Unexpected pool query: ${sql}`);
  };
  pool.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql, params = []) {
      statements.push({ sql, params });
      if (sql.includes('FROM Paciente')) {
        return patientState === 'missing'
          ? [[]]
          : [[{ id: params[0], activo: patientState === 'active' ? 1 : 0 }]];
      }
      if (sql.includes('FROM Odontologo')) {
        return odontologistState === 'missing'
          ? [[]]
          : [[{
            id: params[0],
            activo: odontologistState === 'active' ? 1 : 0,
            usuario_activo: 1,
            rol_activo: 1
          }]];
      }
      if (sql.includes('FROM Consultorio_sillon')) {
        return chairState === 'missing'
          ? [[]]
          : [[{ id: params[0], activo: chairState === 'active' ? 1 : 0 }]];
      }
      if (sql.includes('FROM Cita')) {
        return conflict === 'appointment' ? [[{ id: 33 }]] : [[]];
      }
      if (sql.includes('FROM Bloqueo_horario')) {
        return conflict === 'block' ? [[{ id: 44 }]] : [[]];
      }
      if (sql.includes('INSERT INTO Cita')) return [{ insertId: 55 }];
      if (sql.includes('INSERT INTO Auditoria_Log')) return [{ affectedRows: 1 }];
      assert.fail(`Unexpected transaction query: ${sql}`);
    },
    async commit() { commits += 1; },
    async rollback() { rollbacks += 1; },
    release() {}
  });

  const app = express();
  app.use(express.json());
  app.use('/api/appointments', appointmentRoutes);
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
      setPatientState(value) { patientState = value; },
      setOdontologistState(value) { odontologistState = value; },
      setChairState(value) { chairState = value; },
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

test('appointment creation validates input, existence, permissions, and audits successful transactions', async () => {
  await withAppointmentApp(async (state) => {
    const { request, statements } = state;
    assert.equal((await request('/appointments', {
      method: 'POST',
      body: validAppointment
    })).status, 401);

    for (const role of ['odontologo', 'paciente']) {
      assert.equal((await request('/appointments', {
        role,
        method: 'POST',
        body: validAppointment
      })).status, 403);
    }

    const invalidInterval = await request('/appointments', {
      role: 'admin',
      method: 'POST',
      body: { ...validAppointment, fin: validAppointment.inicio }
    });
    assert.equal(invalidInterval.status, 400);

    const invalidDate = await request('/appointments', {
      role: 'admin',
      method: 'POST',
      body: { ...validAppointment, inicio: '2027-02-30T10:00' }
    });
    assert.equal(invalidDate.status, 400);

    const invalidIds = await request('/appointments', {
      role: 'admin',
      method: 'POST',
      body: { ...validAppointment, paciente_id: 0 }
    });
    assert.equal(invalidIds.status, 400);

    state.setPatientState('missing');
    const missingPatient = await request('/appointments', {
      role: 'admin',
      method: 'POST',
      body: validAppointment
    });
    assert.equal(missingPatient.status, 404);
    assert.match((await missingPatient.json()).error, /paciente/);

    state.setPatientState('active');
    const assistantAppointment = await request('/appointments', {
      role: 'asistente',
      method: 'POST',
      body: validAppointment
    });
    assert.equal(assistantAppointment.status, 201);

    const adminAppointment = await request('/appointments', {
      role: 'admin',
      method: 'POST',
      body: { ...validAppointment, inicio: '2027-01-02T12:00', fin: '2027-01-02T12:30' }
    });
    assert.equal(adminAppointment.status, 201);

    const appointmentInsert = statements.find(({ sql }) => sql.includes('INSERT INTO Cita'));
    assert.deepEqual(appointmentInsert.params, [
      7,
      8,
      9,
      '42',
      '2027-01-02 10:00:00',
      '2027-01-02 10:30:00',
      null
    ]);
    const appointmentConflictQuery = statements.find(({ sql }) => sql.includes('FROM Cita') && sql.includes('FOR UPDATE'));
    assert.match(appointmentConflictQuery.sql, /inicio < \? AND fin > \?/);
    assert.match(appointmentConflictQuery.sql, /estado NOT IN \('cancelada', 'no_asistio'\)/);
    const blockConflictQuery = statements.find(({ sql }) => sql.includes('FROM Bloqueo_horario'));
    assert.match(blockConflictQuery.sql, /consultorio_id = \? OR odontologo_id = \?/);
    const audit = statements.find(({ sql }) => sql.includes('INSERT INTO Auditoria_Log'));
    assert.equal(audit.params[0], '42');
    assert.equal(audit.params[1], 55);
    assert.equal(state.commits, 2);
    assert.equal(state.rollbacks, 1);
  });
});

test('appointment creation rejects overlapping appointments and maintenance blocks', async () => {
  await withAppointmentApp(async (state) => {
    state.setConflict('appointment');
    const response = await state.request('/appointments', {
      role: 'admin',
      method: 'POST',
      body: validAppointment
    });
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /cita/);
    assert.equal(state.rollbacks, 1);
  });

  await withAppointmentApp(async (state) => {
    state.setConflict('block');
    const response = await state.request('/appointments', {
      role: 'asistente',
      method: 'POST',
      body: validAppointment
    });
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /bloqueo/);
    assert.equal(state.rollbacks, 1);
  });
});

test('appointment creation rejects inactive patient, odontologist, or chair', async () => {
  await withAppointmentApp(async (state) => {
    state.setPatientState('inactive');
    assert.equal((await state.request('/appointments', {
      role: 'admin',
      method: 'POST',
      body: validAppointment
    })).status, 409);
  });

  await withAppointmentApp(async (state) => {
    state.setOdontologistState('inactive');
    assert.equal((await state.request('/appointments', {
      role: 'admin',
      method: 'POST',
      body: validAppointment
    })).status, 409);
  });

  await withAppointmentApp(async (state) => {
    state.setChairState('inactive');
    assert.equal((await state.request('/appointments', {
      role: 'admin',
      method: 'POST',
      body: validAppointment
    })).status, 409);
  });
});
