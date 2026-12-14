require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-agenda-only';

const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');
const agendaRoutes = require('../src/routes/agendaRoutes');

async function withAgendaApp(callback) {
  const originalExecute = pool.execute;
  const statements = [];
  pool.execute = async (sql, params = []) => {
    statements.push({ sql, params });
    if (sql.includes('FROM Cita c')) {
      return [[
        {
          id: 1,
          paciente_id: 7,
          odontologo_id: 8,
          consultorio_id: 9,
          inicio: '2026-12-14 09:00:00',
          fin: '2026-12-14 10:00:00',
          estado: 'programada',
          paciente: 'Paciente Uno',
          odontologo: 'Odontólogo Uno',
          consultorio_codigo: 'S1',
          consultorio: 'Sillón 1'
        },
        {
          id: 2,
          paciente_id: 10,
          odontologo_id: 11,
          consultorio_id: 9,
          inicio: '2026-12-14 10:00:00',
          fin: '2026-12-14 10:30:00',
          estado: 'cancelada',
          paciente: 'Paciente Dos',
          odontologo: 'Odontólogo Dos',
          consultorio_codigo: 'S1',
          consultorio: 'Sillón 1'
        }
      ]];
    }
    if (sql.includes('FROM Bloqueo_horario b')) {
      return [[{
        id: 3,
        consultorio_id: 9,
        consultorio_codigo: 'S1',
        consultorio: 'Sillón 1',
        inicio: '2026-12-14 11:00:00',
        fin: '2026-12-14 12:00:00',
        motivo: 'Mantenimiento'
      }]];
    }
    if (sql.includes('FROM Consultorio_sillon')) {
      return [[
        { id: 9, codigo: 'S1', nombre: 'Sillón 1' },
        { id: 12, codigo: 'S2', nombre: 'Sillón 2' }
      ]];
    }
    if (sql.includes('FROM Cita')) {
      return [[
        {
          consultorio_id: 9,
          inicio: '2026-12-14 09:00:00',
          fin: '2026-12-14 10:00:00',
          estado: 'programada'
        },
        {
          consultorio_id: 9,
          inicio: '2026-12-14 10:00:00',
          fin: '2026-12-14 10:30:00',
          estado: 'cancelada'
        }
      ]];
    }
    assert.fail(`Unexpected query: ${sql}`);
  };

  const app = express();
  app.use('/api/agenda', agendaRoutes);
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    return res.status(500).json({ error: 'Error interno del servidor.' });
  });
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

  async function request(path, role) {
    return fetch(`http://127.0.0.1:${server.address().port}/api/agenda${path}`, {
      headers: {
        Connection: 'close',
        ...(role ? { Authorization: `Bearer ${createToken(role)}` } : {})
      }
    });
  }

  try {
    await callback({ request, statements });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    pool.execute = originalExecute;
  }
}

test('daily agenda requires a date, applies RBAC, reports metrics, and calculates chair intervals', async () => {
  await withAgendaApp(async ({ request, statements }) => {
    assert.equal((await request('/day')).status, 401);
    assert.equal((await request('/day', 'paciente')).status, 403);
    assert.equal((await request('/day?date=2026-02-30', 'admin')).status, 400);
    assert.equal((await request('/day?date=9999-12-31', 'admin')).status, 400);
    assert.equal((await request('/day', 'admin')).status, 400);
    assert.equal(statements.length, 0);

    const response = await request('/day?date=2026-12-14', 'asistente');
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.fecha, '2026-12-14');
    assert.deepEqual(data.metricas, {
      total: 2,
      programadas: 1,
      confirmadas: 0,
      completadas: 0,
      canceladas: 1,
      no_asistio: 0
    });
    assert.equal(data.citas.length, 2);
    assert.deepEqual(data.disponibilidad_sillones[0].intervalos_libres, [
      { inicio: '2026-12-14T00:00:00', fin: '2026-12-14T09:00:00' },
      { inicio: '2026-12-14T10:00:00', fin: '2026-12-14T11:00:00' },
      { inicio: '2026-12-14T12:00:00', fin: '2026-12-15T00:00:00' }
    ]);
    assert.deepEqual(data.disponibilidad_sillones[1].intervalos_libres, [
      { inicio: '2026-12-14T00:00:00', fin: '2026-12-15T00:00:00' }
    ]);
    assert.match(statements.find(({ sql }) => sql.includes('FROM Cita c')).sql, /c\.inicio < \? AND c\.fin > \?/);
    assert.match(
      statements.find(({ sql }) => sql.includes('SELECT consultorio_id, inicio, fin, estado')).sql,
      /activo = 1 AND inicio < \? AND fin > \?/
    );
  });
});

test('weekly agenda requires a valid seven-day range and restricts odontologists to their appointments', async () => {
  await withAgendaApp(async ({ request, statements }) => {
    assert.equal((await request('/week?start=2026-12-14', 'admin')).status, 400);
    assert.equal((await request('/week?start=2026-12-14&end=2026-12-21', 'admin')).status, 400);
    assert.equal((await request('/week?start=9999-12-25&end=9999-12-31', 'admin')).status, 400);
    assert.equal((await request('/week?start=2026-12-15&end=2026-12-21', 'odontologo')).status, 200);

    const appointmentQuery = statements.find(({ sql }) => sql.includes('FROM Cita c'));
    assert.match(appointmentQuery.sql, /o\.usuario_id = \?/);
    assert.deepEqual(appointmentQuery.params, [
      '2026-12-22 00:00:00',
      '2026-12-15 00:00:00',
      '42'
    ]);
    assert.deepEqual(statements.find(({ sql }) => sql.includes('FROM Bloqueo_horario b')).params, [
      '2026-12-22 00:00:00',
      '2026-12-15 00:00:00'
    ]);
  });
});
