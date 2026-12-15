require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-closure-only';

const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');
const { validateClinicalAttentionInput } = require('../src/controllers/clinicalAttentionController');
const { validateUserInput } = require('../src/controllers/userController');
const clinicalAttentionRoutes = require('../src/routes/clinicalAttentionRoutes');
const userRoutes = require('../src/routes/userRoutes');

function createToken(role, subject = '1') {
  return jwt.sign(
    { role },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', subject, expiresIn: '5m' }
  );
}

test('PB04 and PB01 validators enforce anamnesis, oral exam, role, and password rules', () => {
  assert.match(validateClinicalAttentionInput({ paciente_id: 1, anamnesis: ' ', examen_bucal: 'OK' }).error, /anamnesis/);
  assert.match(validateClinicalAttentionInput({ paciente_id: 1, anamnesis: 'Dolor', examen_bucal: '' }).error, /examen bucal/);
  assert.equal(validateClinicalAttentionInput({
    paciente_id: 1,
    motivo_consulta: 'Dolor molar',
    anamnesis: 'Dolor al masticar hace 2 días',
    alergias: 'Penicilina',
    examen_bucal: 'Caries profunda pieza 36'
  }).value.alergias, 'Penicilina');

  assert.match(validateUserInput({ nombres: 'Ana', apellidos: 'Perez', email: 'a@b.com', rol: 'otro', password: 'Password123' }).error, /rol/);
  assert.match(validateUserInput({ nombres: 'Ana', apellidos: 'Perez', email: 'a@b.com', rol: 'odontologo', password: 'Password123' }).error, /COP/);
  assert.equal(validateUserInput({
    nombres: 'María',
    apellidos: 'Admisión',
    email: 'maria@dentaliss.com',
    rol: 'asistente',
    password: 'Password123'
  }).value.rol, 'asistente');
});

test('PB04 clinical attention endpoints enforce odontologist role and persist history + audit log', async () => {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  let committed = false;

  pool.execute = async (sql) => {
    if (sql.includes('FROM Atencion_clinica')) {
      return [[{
        id: 6,
        paciente_id: 1,
        paciente_dni: '71234567',
        paciente: 'Lucía Quispe',
        anamnesis: 'Sensibilidad dental',
        examen_bucal: 'Caries oclusal'
      }]];
    }
    return [[]];
  };

  pool.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql) {
      if (sql.includes('FROM Odontologo')) return [[{ id: 2, activo: 1, usuario_activo: 1, rol_activo: 1 }]];
      if (sql.includes('FROM Paciente')) return [[{ id: 1, dni: '71234567', activo: 1 }]];
      if (sql.includes('FROM Historia_clinica')) return [[]];
      if (sql.includes('INSERT INTO Historia_clinica')) return [{ insertId: 10 }];
      if (sql.includes('INSERT INTO Atencion_clinica')) return [{ insertId: 25 }];
      if (sql.includes('INSERT INTO Auditoria_Log')) return [{ affectedRows: 1 }];
      assert.fail(`Unexpected SQL in PB04 test: ${sql}`);
    },
    async commit() { committed = true; },
    async rollback() {},
    release() {}
  });

  const app = express();
  app.use(express.json());
  app.use('/api/clinical-attentions', clinicalAttentionRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/clinical-attentions`;
  try {
    assert.equal((await fetch(baseUrl, { headers: { Authorization: `Bearer ${createToken('admin')}`, Connection: 'close' } })).status, 403);
    assert.equal((await fetch(baseUrl, { headers: { Authorization: `Bearer ${createToken('asistente')}`, Connection: 'close' } })).status, 403);

    const createRes = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${createToken('odontologo')}`,
        Connection: 'close'
      },
      body: JSON.stringify({
        paciente_id: 1,
        motivo_consulta: 'Control preventivo',
        anamnesis: 'Sin dolor agudo, sensibilidad leve al frío',
        antecedentes: 'Sin comorbilidades',
        alergias: 'Ninguna conocida',
        examen_bucal: 'Placa leve en sector anteroinferior'
      })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.id, 25);
    assert.equal(created.historia_clinica_id, 10);
    assert.equal(committed, true);
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test('PB01/PB15 user management and audit endpoints enforce admin role and logical deactivation', async () => {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  let committed = false;

  pool.execute = async (sql) => {
    if (sql.includes('FROM Auditoria_Log')) {
      return [[{ id: 1, accion: 'CREATE', entidad: 'Usuario', entidad_id: 2, usuario: 'Admin Dentaliss' }]];
    }
    return [[{ id: 1, email: 'admin@dentaliss.com', rol: 'admin', activo: 1 }]];
  };

  pool.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql) {
      if (sql.includes('FROM Rol')) return [[{ id: 3 }]];
      if (sql.includes('INSERT INTO Usuario')) return [{ insertId: 14 }];
      if (sql.includes('SELECT id, activo FROM Usuario')) return [[{ id: 14, activo: 1 }]];
      if (sql.includes('UPDATE Usuario SET activo = ?')) return [{ affectedRows: 1 }];
      if (sql.includes('INSERT INTO Auditoria_Log')) return [{ affectedRows: 1 }];
      assert.fail(`Unexpected SQL in PB01/PB15 test: ${sql}`);
    },
    async commit() { committed = true; },
    async rollback() {},
    release() {}
  });

  const app = express();
  app.use(express.json());
  app.use('/api/users', userRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/users`;
  const adminHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${createToken('admin', '1')}`, Connection: 'close' };
  try {
    assert.equal((await fetch(baseUrl, { headers: { Authorization: `Bearer ${createToken('asistente')}`, Connection: 'close' } })).status, 403);

    const createRes = await fetch(baseUrl, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        nombres: 'María',
        apellidos: 'Admisión',
        email: 'maria@dentaliss.com',
        rol: 'asistente',
        password: 'Password123'
      })
    });
    assert.equal(createRes.status, 201);
    assert.equal((await createRes.json()).id, 14);

    const selfDeactivate = await fetch(`${baseUrl}/1`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ activo: false })
    });
    assert.equal(selfDeactivate.status, 409);

    const deactivateOther = await fetch(`${baseUrl}/14`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ activo: false })
    });
    assert.equal(deactivateOther.status, 200);
    assert.equal(committed, true);

    const auditRes = await fetch(`${baseUrl}/audit`, { headers: adminHeaders });
    assert.equal(auditRes.status, 200);
    assert.equal((await auditRes.json()).length, 1);
  } finally {
    pool.execute = originalExecute;
    pool.getConnection = originalGetConnection;
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});
