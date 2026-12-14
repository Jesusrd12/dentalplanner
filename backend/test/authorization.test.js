require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-authorization-only';

const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');
const appointmentRoutes = require('../src/routes/appointmentRoutes');
const patientRoutes = require('../src/routes/patientRoutes');

function createToken(role, expiresIn = '5m') {
  return jwt.sign(
    { role },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', subject: '42', expiresIn }
  );
}

async function withPoolStubs(callback) {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const appointmentQueries = [];
  pool.execute = async (sql, params) => {
    if (sql.includes('FROM Cita')) appointmentQueries.push({ sql, params });
    return [[]];
  };
  pool.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql, params = []) {
      if (sql.includes('FROM Paciente')) return [[{ id: params[0], activo: 1 }]];
      if (sql.includes('FROM Odontologo')) {
        return [[{ id: params[0], activo: 1, usuario_activo: 1, rol_activo: 1 }]];
      }
      if (sql.includes('FROM Consultorio_sillon')) {
        return [[{ id: params[0], activo: 1 }]];
      }
      if (sql.includes('FROM Cita')) return [[]];
      if (sql.includes('FROM Bloqueo_horario')) return [[]];
      if (sql.includes('INSERT INTO Paciente')) return [{ insertId: 101 }];
      if (sql.includes('INSERT INTO Cita')) return [{ insertId: 202 }];
      if (sql.includes('INSERT INTO Auditoria_Log')) return [{ affectedRows: 1 }];
      assert.fail('Unexpected database query in authorization test');
    },
    async commit() {},
    async rollback() {},
    release() {}
  });
  try {
    await callback(appointmentQueries);
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
  }
}

test('patient and appointment endpoints enforce authentication and role permissions', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/patients', patientRoutes);
  app.use('/api/appointments', appointmentRoutes);
  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  async function request(path, { role, token, method = 'GET', body } = {}) {
    const bearerToken = token || (role ? createToken(role) : null);
    return fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Connection: 'close',
        ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
  }

  try {
    await withPoolStubs(async (appointmentQueries) => {
      assert.equal((await request('/patients')).status, 401);
      assert.equal((await request('/appointments', {
        token: createToken('admin', -1)
      })).status, 401);

      for (const role of ['admin', 'asistente']) {
        assert.equal((await request('/patients', { role })).status, 200);
      }
      for (const role of ['admin', 'asistente', 'odontologo']) {
        assert.equal((await request('/appointments', { role })).status, 200);
      }
      assert.equal(appointmentQueries.length, 3);
      assert.doesNotMatch(appointmentQueries[0].sql, /o\.usuario_id = \?/);
      assert.doesNotMatch(appointmentQueries[1].sql, /o\.usuario_id = \?/);
      assert.match(appointmentQueries[2].sql, /o\.usuario_id = \?/);
      assert.deepEqual(appointmentQueries[2].params, ['42']);

      assert.equal((await request('/patients', { role: 'odontologo' })).status, 403);
      assert.equal((await request('/patients', { role: 'paciente' })).status, 403);
      assert.equal((await request('/appointments', { role: 'paciente' })).status, 403);

      const patientCreation = await request('/patients', {
        role: 'asistente',
        method: 'POST',
        body: {
          dni: '87654321',
          nombres: 'Paciente',
          apellidos: 'De prueba',
          email: 'hu03@example.test'
        }
      });
      assert.equal(patientCreation.status, 201);

      const forbiddenPatientCreation = await request('/patients', {
        role: 'paciente',
        method: 'POST',
        body: {
          dni: '87654322',
          nombres: 'Paciente',
          apellidos: 'No autorizado',
          email: 'forbidden@example.test'
        }
      });
      assert.equal(forbiddenPatientCreation.status, 403);

      const appointmentCreation = await request('/appointments', {
        role: 'admin',
        method: 'POST',
        body: {
          paciente_id: 1,
          odontologo_id: 1,
          consultorio_id: 1,
          inicio: '2027-01-02T10:00:00',
          fin: '2027-01-02T10:30:00'
        }
      });
      assert.equal(appointmentCreation.status, 201);

      const forbiddenAppointmentCreation = await request('/appointments', {
        role: 'odontologo',
        method: 'POST',
        body: {
          paciente_id: 1,
          odontologo_id: 1,
          consultorio_id: 1,
          inicio: '2027-01-02T11:00:00',
          fin: '2027-01-02T11:30:00'
        }
      });
      assert.equal(forbiddenAppointmentCreation.status, 403);
    });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('patient DNI search validates input, authorization, and active patient lookup', async () => {
  const originalExecute = pool.execute;
  const queries = [];
  const patient = {
    id: 7,
    dni: '12345678',
    nombres: 'Ana',
    apellidos: 'Pérez',
    telefono: null,
    email: 'ana@example.test',
    fecha_nacimiento: '1990-02-28'
  };
  pool.execute = async (sql, params) => {
    queries.push({ sql, params });
    return params[0] === patient.dni ? [[patient]] : [[]];
  };

  const app = express();
  app.use('/api/patients', patientRoutes);
  app.use('/api/pacientes', patientRoutes);
  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  async function request(path, role) {
    return fetch(`${baseUrl}${path}`, {
      headers: {
        Connection: 'close',
        ...(role ? { Authorization: `Bearer ${createToken(role)}` } : {})
      }
    });
  }

  try {
    assert.equal((await request('/pacientes/dni/12345678')).status, 401);
    assert.equal((await request('/pacientes/dni/12345678', 'paciente')).status, 403);

    const invalidDni = await request('/pacientes/dni/1234ABCD', 'admin');
    assert.equal(invalidDni.status, 400);
    assert.match((await invalidDni.json()).error, /8 dígitos/);

    for (const role of ['admin', 'asistente']) {
      const found = await request('/pacientes/dni/12345678', role);
      assert.equal(found.status, 200);
      assert.deepEqual(await found.json(), patient);
    }

    const englishAlias = await request('/patients/dni/12345678', 'admin');
    assert.equal(englishAlias.status, 200);

    const missing = await request('/pacientes/dni/87654321', 'asistente');
    assert.equal(missing.status, 404);
    assert.match((await missing.json()).error, /No se encontró/);

    assert.equal(queries.length, 4);
    assert.ok(queries.every(({ sql }) => /dni = \? AND activo = 1/.test(sql)));
    assert.deepEqual(queries.map(({ params }) => params), [
      ['12345678'],
      ['12345678'],
      ['12345678'],
      ['87654321']
    ]);
  } finally {
    pool.execute = originalExecute;
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
