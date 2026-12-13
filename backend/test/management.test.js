require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-management-only';

const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');
const chairRoutes = require('../src/routes/chairRoutes');
const odontologistRoutes = require('../src/routes/odontologistRoutes');

const odontologistInput = {
  nombres: 'María',
  apellidos: 'Pérez',
  email: 'maria@example.test',
  password: 'secure-password',
  registro_profesional: 'COP-12345',
  especialidad: 'Ortodoncia'
};

async function withManagementApp(callback) {
  const originalExecute = pool.execute;
  const originalGetConnection = pool.getConnection;
  const statements = [];
  let duplicateIndex = null;
  let commits = 0;
  let rollbacks = 0;

  pool.execute = async (sql, params = []) => {
    statements.push({ sql, params });
    if (sql.includes('FROM Odontologo')) {
      return [[{
        id: 11,
        registro_profesional: 'COP-12345',
        especialidad: 'Ortodoncia',
        usuario_id: 21,
        email: 'maria@example.test',
        nombres: 'María',
        apellidos: 'Pérez'
      }]];
    }
    if (sql.includes('FROM Consultorio_sillon')) {
      return sql.includes('WHERE activo = 1')
        ? [[{ id: 31, codigo: 'S1', nombre: 'Sillón 1', descripcion: null, activo: 1 }]]
        : [[
          { id: 31, codigo: 'S1', nombre: 'Sillón 1', descripcion: null, activo: 1 },
          { id: 32, codigo: 'S2', nombre: 'Sillón 2', descripcion: null, activo: 0 }
        ]];
    }
    assert.fail(`Unexpected pool query: ${sql}`);
  };
  pool.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql, params = []) {
      statements.push({ sql, params });
      if (sql.includes('SELECT id FROM Rol')) return [[{ id: 2 }]];
      if (sql.includes('INSERT INTO Usuario')) {
        if (duplicateIndex === 'uq_usuario_email') {
          throw { code: 'ER_DUP_ENTRY', message: "Duplicate entry for key 'uq_usuario_email'" };
        }
        return [{ insertId: 21 }];
      }
      if (sql.includes('INSERT INTO Odontologo')) {
        if (duplicateIndex === 'uq_odontologo_registro_profesional') {
          throw {
            code: 'ER_DUP_ENTRY',
            message: "Duplicate entry for key 'uq_odontologo_registro_profesional'"
          };
        }
        return [{ insertId: 11 }];
      }
      if (sql.includes('INSERT INTO Consultorio_sillon')) {
        if (duplicateIndex === 'uq_consultorio_codigo') {
          throw {
            code: 'ER_DUP_ENTRY',
            message: "Duplicate entry for key 'uq_consultorio_codigo'"
          };
        }
        return [{ insertId: 31 }];
      }
      if (sql.includes('SELECT id FROM Consultorio_sillon')) {
        return params[0] === 999 ? [[]] : [[{ id: params[0] }]];
      }
      if (sql.includes('UPDATE Consultorio_sillon')) return [{ affectedRows: 1 }];
      if (sql.includes('INSERT INTO Auditoria_Log')) return [{ affectedRows: 1 }];
      assert.fail(`Unexpected transaction query: ${sql}`);
    },
    async commit() { commits += 1; },
    async rollback() { rollbacks += 1; },
    release() {}
  });

  const app = express();
  app.use(express.json());
  app.use('/api/odontologists', odontologistRoutes);
  app.use('/api/odontologos', odontologistRoutes);
  app.use('/api/chairs', chairRoutes);
  app.use('/api/consultorios', chairRoutes);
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
      setDuplicateIndex(index) { duplicateIndex = index; },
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

test('odontologist registration is admin-only and atomically stores a bcrypt hash and audit event', async () => {
  await withManagementApp(async (state) => {
    const { request, statements } = state;
    assert.equal((await request('/odontologists')).status, 401);
    assert.equal((await request('/odontologists', { role: 'paciente' })).status, 403);
    assert.equal((await request('/odontologists', {
      role: 'asistente',
      method: 'POST',
      body: odontologistInput
    })).status, 403);

    const invalid = await request('/odontologists', {
      role: 'admin',
      method: 'POST',
      body: { ...odontologistInput, registro_profesional: '' }
    });
    assert.equal(invalid.status, 400);

    const created = await request('/odontologists', {
      role: 'admin',
      method: 'POST',
      body: odontologistInput
    });
    assert.equal(created.status, 201);
    assert.deepEqual(await created.json(), {
      id: 11,
      usuario_id: 21,
      message: 'Odontólogo registrado.'
    });

    const userInsert = statements.find(({ sql }) => sql.includes('INSERT INTO Usuario'));
    assert.ok(await bcrypt.compare(odontologistInput.password, userInsert.params[2]));
    assert.notEqual(userInsert.params[2], odontologistInput.password);
    const auditInsert = statements.find(({ sql }) => sql.includes('INSERT INTO Auditoria_Log'));
    assert.equal(auditInsert.params[0], '42');
    assert.equal(JSON.parse(auditInsert.params[2]).usuario_id, 21);
    assert.equal(state.commits, 1);
  });
});

test('duplicate odontologist email and COP registrations return 409 and roll back', async () => {
  await withManagementApp(async (state) => {
    const { request, setDuplicateIndex } = state;
    setDuplicateIndex('uq_usuario_email');
    const duplicateEmail = await request('/odontologists', {
      role: 'admin',
      method: 'POST',
      body: odontologistInput
    });
    assert.equal(duplicateEmail.status, 409);
    assert.match((await duplicateEmail.json()).error, /correo electrónico/);

    setDuplicateIndex('uq_odontologo_registro_profesional');
    const duplicateCop = await request('/odontologists', {
      role: 'admin',
      method: 'POST',
      body: odontologistInput
    });
    assert.equal(duplicateCop.status, 409);
    assert.match((await duplicateCop.json()).error, /registro COP/);
    assert.equal(state.rollbacks, 2);
  });
});

test('chair listing, creation, and activation are permission-checked and audited', async () => {
  await withManagementApp(async (state) => {
    const { request, statements } = state;
    assert.equal((await request('/chairs')).status, 401);
    assert.equal((await request('/chairs', { role: 'paciente' })).status, 403);

    const assistantList = await request('/chairs', { role: 'asistente' });
    assert.equal(assistantList.status, 200);
    assert.equal((await assistantList.json()).length, 1);
    assert.match(statements.find(({ sql }) => sql.includes('FROM Consultorio_sillon')).sql, /WHERE activo = 1/);

    const invalid = await request('/chairs', {
      role: 'admin',
      method: 'POST',
      body: { codigo: '', nombre: 'Sillón' }
    });
    assert.equal(invalid.status, 400);

    const created = await request('/chairs', {
      role: 'admin',
      method: 'POST',
      body: { codigo: 'S3', nombre: 'Sillón 3', descripcion: 'Box tres' }
    });
    assert.equal(created.status, 201);

    const forbiddenCreate = await request('/chairs', {
      role: 'asistente',
      method: 'POST',
      body: { codigo: 'S4', nombre: 'Sillón 4' }
    });
    assert.equal(forbiddenCreate.status, 403);

    const invalidUpdate = await request('/chairs/abc', {
      role: 'admin',
      method: 'PATCH',
      body: { activo: false }
    });
    assert.equal(invalidUpdate.status, 400);

    const updated = await request('/chairs/31', {
      role: 'admin',
      method: 'PATCH',
      body: { activo: false }
    });
    assert.equal(updated.status, 200);
    assert.equal((await request('/chairs/31', {
      role: 'asistente',
      method: 'PATCH',
      body: { activo: true }
    })).status, 403);

    const missing = await request('/chairs/999', {
      role: 'admin',
      method: 'PATCH',
      body: { activo: false }
    });
    assert.equal(missing.status, 404);
    assert.equal(statements.filter(({ sql }) => sql.includes('INSERT INTO Auditoria_Log')).length, 2);
    assert.equal(state.commits, 2);
  });
});

test('duplicate chair codes return 409', async () => {
  await withManagementApp(async (state) => {
    const { request, setDuplicateIndex } = state;
    setDuplicateIndex('uq_consultorio_codigo');
    const response = await request('/consultorios', {
      role: 'admin',
      method: 'POST',
      body: { codigo: 'S1', nombre: 'Sillón existente' }
    });
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /código/);
    assert.equal(state.rollbacks, 1);
  });
});
