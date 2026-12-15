require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-sprint5-only';

const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');
const { validateAppointmentStatusInput } = require('../src/controllers/appointmentController');
const { validateFollowUpInput, validateDischargeInput } = require('../src/controllers/continuityController');
const appointmentRoutes = require('../src/routes/appointmentRoutes');
const continuityRoutes = require('../src/routes/continuityRoutes');
const reportRoutes = require('../src/routes/reportRoutes');

function createToken(role, subject = '42') {
  return jwt.sign(
    { role },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', subject, expiresIn: '5m' }
  );
}

test('PB12 and PB13 validators check status transitions, follow-up interval, and discharge reason', () => {
  assert.match(validateAppointmentStatusInput({ estado: 'invalido' }).error, /programada/);
  assert.deepEqual(validateAppointmentStatusInput({ estado: 'No Asistió' }).value, { estado: 'no_asistio' });
  assert.deepEqual(validateAppointmentStatusInput({ estado: 'confirmada' }).value, { estado: 'confirmada' });

  assert.match(validateFollowUpInput({ paciente_id: 1, consultorio_id: 1, inicio: '2027-01-02T10:00', fin: '2027-01-02T09:00' }).error, /posterior/);
  assert.match(validateDischargeInput({ paciente_id: 1, motivo_alta: '  ' }).error, /motivo del alta/);
});

test('PB13 updates appointment status for admin/asistente and audits the transition', async () => {
  const originalGetConnection = pool.getConnection;
  const auditInserts = [];
  let committed = false;

  pool.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql, params = []) {
      if (sql.includes('SELECT id, estado, activo FROM Cita')) {
        return [[{ id: 10, estado: 'programada', activo: 1 }]];
      }
      if (sql.includes('UPDATE Cita SET estado = ?')) return [{ affectedRows: 1 }];
      if (sql.includes('INSERT INTO Auditoria_Log')) {
        auditInserts.push(params);
        return [{ affectedRows: 1 }];
      }
      assert.fail(`Unexpected SQL in PB13 test: ${sql}`);
    },
    async commit() { committed = true; },
    async rollback() {},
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

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/appointments`;
  try {
    const forbiddenRes = await fetch(`${baseUrl}/10/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${createToken('odontologo')}`,
        Connection: 'close'
      },
      body: JSON.stringify({ estado: 'confirmada' })
    });
    assert.equal(forbiddenRes.status, 403);

    const okRes = await fetch(`${baseUrl}/10/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${createToken('asistente')}`,
        Connection: 'close'
      },
      body: JSON.stringify({ estado: 'completada' })
    });
    assert.equal(okRes.status, 200);
    const data = await okRes.json();
    assert.equal(data.estado, 'completada');
    assert.equal(committed, true);
    assert.equal(auditInserts.length, 1);
  } finally {
    pool.getConnection = originalGetConnection;
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test('PB12 schedules follow-up appointment with overlap check and registers clinical discharge', async () => {
  const originalGetConnection = pool.getConnection;
  let simulateOverlap = false;
  let planFinalized = false;

  pool.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql) {
      if (sql.includes('FROM Odontologo')) {
        return [[{ id: 2, activo: 1, usuario_activo: 1, rol_activo: 1 }]];
      }
      if (sql.includes('FROM Paciente')) return [[{ id: 1, activo: 1 }]];
      if (sql.includes('FROM Consultorio_sillon')) return [[{ id: 3, activo: 1 }]];
      if (sql.includes('SELECT id FROM Cita')) return simulateOverlap ? [[{ id: 99 }]] : [[]];
      if (sql.includes('FROM Bloqueo_horario')) return [[]];
      if (sql.includes('INSERT INTO Cita')) return [{ insertId: 501 }];
      if (sql.includes('FROM Plan_tratamiento')) return [[{ id: 7, paciente_id: 1, odontologo_id: 2, activo: 1 }]];
      if (sql.includes("SET estado = 'finalizado'")) {
        planFinalized = true;
        return [{ affectedRows: 1 }];
      }
      if (sql.includes('INSERT INTO Alta_clinica')) return [{ insertId: 88 }];
      if (sql.includes('INSERT INTO Auditoria_Log')) return [{ affectedRows: 1 }];
      assert.fail(`Unexpected SQL in PB12 test: ${sql}`);
    },
    async commit() {},
    async rollback() {},
    release() {}
  });

  const app = express();
  app.use(express.json());
  app.use('/api/continuity', continuityRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/continuity`;
  try {
    simulateOverlap = true;
    const conflictRes = await fetch(`${baseUrl}/next-appointment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${createToken('odontologo')}`,
        Connection: 'close'
      },
      body: JSON.stringify({
        paciente_id: 1,
        consultorio_id: 3,
        inicio: '2027-02-01T10:00',
        fin: '2027-02-01T10:30'
      })
    });
    assert.equal(conflictRes.status, 409);

    simulateOverlap = false;
    const followUpRes = await fetch(`${baseUrl}/next-appointment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${createToken('odontologo')}`,
        Connection: 'close'
      },
      body: JSON.stringify({
        paciente_id: 1,
        consultorio_id: 3,
        inicio: '2027-02-01T11:00',
        fin: '2027-02-01T11:30',
        motivo: 'Segunda sesión endodoncia'
      })
    });
    assert.equal(followUpRes.status, 201);
    assert.equal((await followUpRes.json()).id, 501);

    const dischargeRes = await fetch(`${baseUrl}/discharge`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${createToken('odontologo')}`,
        Connection: 'close'
      },
      body: JSON.stringify({
        paciente_id: 1,
        plan_tratamiento_id: 7,
        motivo_alta: 'Tratamiento completado satisfactoriamente',
        observaciones: 'Control preventivo en 6 meses'
      })
    });
    assert.equal(dischargeRes.status, 201);
    assert.equal((await dischargeRes.json()).id, 88);
    assert.equal(planFinalized, true);
  } finally {
    pool.getConnection = originalGetConnection;
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test('PB14 control reports enforce admin role and return the four summary datasets', async () => {
  const originalExecute = pool.execute;

  pool.execute = async (sql) => {
    if (sql.includes('FROM Atencion_clinica')) return [[{ periodo: '2026-12-14', total: 4 }]];
    if (sql.includes('FROM Plan_tratamiento')) return [[{ estado: 'aceptado', total: 3 }, { estado: 'propuesto', total: 2 }]];
    if (sql.includes('FROM Procedimiento_clinico')) return [[{ procedimiento: 'Profilaxis dental', total: 5 }]];
    if (sql.includes('FROM Cita')) return [[{ estado: 'completada', total: 6 }]];
    return [[]];
  };

  const app = express();
  app.use('/api/reports', reportRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/reports`;
  try {
    assert.equal((await fetch(baseUrl, { headers: { Authorization: `Bearer ${createToken('asistente')}`, Connection: 'close' } })).status, 403);
    assert.equal((await fetch(baseUrl, { headers: { Authorization: `Bearer ${createToken('odontologo')}`, Connection: 'close' } })).status, 403);

    const badRange = await fetch(`${baseUrl}?desde=2026-12-20&hasta=2026-12-10`, {
      headers: { Authorization: `Bearer ${createToken('admin')}`, Connection: 'close' }
    });
    assert.equal(badRange.status, 400);

    const okRes = await fetch(`${baseUrl}?desde=2026-12-01&hasta=2026-12-31`, {
      headers: { Authorization: `Bearer ${createToken('admin')}`, Connection: 'close' }
    });
    assert.equal(okRes.status, 200);
    const data = await okRes.json();
    assert.equal(data.atenciones_por_periodo[0].total, 4);
    assert.equal(data.planes_por_estado.length, 2);
    assert.equal(data.tratamientos_mas_frecuentes[0].procedimiento, 'Profilaxis dental');
    assert.equal(data.citas_por_estado[0].estado, 'completada');
  } finally {
    pool.execute = originalExecute;
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});
