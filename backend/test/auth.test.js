require('dotenv').config();
process.env.JWT_SECRET = 'test-secret-for-authentication-only';
process.env.JWT_EXPIRES_IN = '5m';

const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const pool = require('../src/config/db');
const { login, getCurrentUser } = require('../src/controllers/authController');
const authJwt = require('../src/middlewares/authJwt');
const authRoutes = require('../src/routes/authRoutes');

const user = {
  id: 7,
  email: 'asistente@example.test',
  password_hash: null,
  nombres: 'Ana',
  apellidos: 'Pérez',
  role: 'asistente'
};

function createResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

async function withExecuteStub(execute, callback) {
  const originalExecute = pool.execute;
  pool.execute = execute;
  try {
    await callback();
  } finally {
    pool.execute = originalExecute;
  }
}

test('login issues an expiring JWT and records the successful actor', async () => {
  user.password_hash = await bcrypt.hash('correct-password', 4);
  const statements = [];

  await withExecuteStub(async (sql, params) => {
    statements.push({ sql, params });
    return sql.includes('SELECT')
      ? [[user]]
      : [{ affectedRows: 1 }];
  }, async () => {
    const response = createResponse();
    let forwardedError;
    await login(
      { body: { email: ' ASISTENTE@example.test ', password: 'correct-password' } },
      response,
      (error) => { forwardedError = error; }
    );

    assert.equal(forwardedError, undefined);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.user.id, user.id);
    assert.equal(response.body.user.role, user.role);

    const payload = jwt.verify(response.body.token, process.env.JWT_SECRET, {
      algorithms: ['HS256']
    });
    assert.equal(payload.sub, String(user.id));
    assert.equal(payload.role, user.role);
    assert.equal(payload.exp - payload.iat, 5 * 60);
    assert.equal(payload.email, undefined);

    assert.equal(statements.length, 2);
    assert.deepEqual(statements[0].params, ['asistente@example.test']);
    assert.match(statements[1].sql, /INSERT INTO Auditoria_Log/);
    assert.deepEqual(statements[1].params.slice(0, 2), [user.id, user.id]);
    assert.deepEqual(JSON.parse(statements[1].params[2]), { source: 'login' });
  });
});

test('unknown email and wrong password share the same 401 response', async (t) => {
  const cases = [
    { email: user.email, password: 'wrong-password', users: [user] },
    { email: 'unknown@example.test', password: 'wrong-password', users: [] }
  ];

  for (const loginCase of cases) {
    await t.test(loginCase.email, async () => {
      await withExecuteStub(async () => [[...loginCase.users]], async () => {
        const response = createResponse();
        let forwardedError;
        await login(
          { body: { email: loginCase.email, password: loginCase.password } },
          response,
          (error) => { forwardedError = error; }
        );

        assert.equal(forwardedError, undefined);
        assert.equal(response.statusCode, 401);
        assert.deepEqual(response.body, { error: 'Correo o contraseña incorrectos.' });
      });
    });
  }
});

test('current-user endpoint returns only an active user from the database', async () => {
  await withExecuteStub(async (sql) => {
    assert.match(sql, /u\.activo = 1 AND r\.activo = 1/);
    return [[{
      id: user.id,
      email: user.email,
      nombres: user.nombres,
      apellidos: user.apellidos,
      role: user.role
    }]];
  }, async () => {
    const response = createResponse();
    let forwardedError;
    await getCurrentUser(
      { user: { sub: String(user.id) } },
      response,
      (error) => { forwardedError = error; }
    );

    assert.equal(forwardedError, undefined);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body.user, {
      id: user.id,
      email: user.email,
      nombre: 'Ana Pérez',
      role: 'asistente'
    });
  });
});

test('JWT middleware accepts signed tokens and rejects expired or malformed tokens', () => {
  const validToken = jwt.sign(
    { role: user.role },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', subject: String(user.id), expiresIn: '5m' }
  );
  const validRequest = { headers: { authorization: `Bearer ${validToken}` } };
  const validResponse = createResponse();
  let nextCalled = false;
  authJwt(validRequest, validResponse, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.equal(validRequest.user.sub, String(user.id));

  const expiredToken = jwt.sign(
    { role: user.role },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', subject: String(user.id), expiresIn: -1 }
  );
  for (const token of [expiredToken, 'not-a-jwt']) {
    const response = createResponse();
    authJwt({ headers: { authorization: `Bearer ${token}` } }, response, () => {
      assert.fail('invalid tokens must not continue to the route');
    });
    assert.equal(response.statusCode, 401);
    assert.equal(response.body.error, 'El token no es válido o ha expirado.');
  }
});

test('HTTP auth routes cover valid login, generic failures, and verified session restore', async () => {
  user.password_hash = await bcrypt.hash('correct-password', 4);
  const auditEvents = [];
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  try {
    await withExecuteStub(async (sql, params) => {
      if (sql.includes('u.email = ?')) {
        return [params[0] === user.email ? [user] : []];
      }
      if (sql.includes('u.id = ?')) {
        return [String(params[0]) === String(user.id) ? [user] : []];
      }
      if (sql.includes('INSERT INTO Auditoria_Log')) {
        auditEvents.push(params);
        return [{ affectedRows: 1 }];
      }
      assert.fail('Unexpected database query in auth test');
    }, async () => {
      const baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`;
      const sendLogin = (email, password) => fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Connection: 'close' },
        body: JSON.stringify({ email, password })
      });

      const validResponse = await sendLogin(user.email, 'correct-password');
      const validBody = await validResponse.json();
      assert.equal(validResponse.status, 200);
      assert.ok(validBody.token);
      assert.equal(auditEvents.length, 1);
      assert.deepEqual(auditEvents[0].slice(0, 2), [user.id, user.id]);

      const wrongPassword = await sendLogin(user.email, 'wrong-password');
      const wrongPasswordBody = await wrongPassword.json();
      const unknownEmail = await sendLogin('unknown@example.test', 'wrong-password');
      const unknownEmailBody = await unknownEmail.json();
      assert.equal(wrongPassword.status, 401);
      assert.equal(unknownEmail.status, 401);
      assert.deepEqual(wrongPasswordBody, unknownEmailBody);

      const currentSession = await fetch(`${baseUrl}/me`, {
        headers: { Authorization: `Bearer ${validBody.token}`, Connection: 'close' }
      });
      assert.equal(currentSession.status, 200);
      assert.equal((await currentSession.json()).user.role, user.role);

      const invalidSession = await fetch(`${baseUrl}/me`, {
        headers: { Authorization: 'Bearer invalid-token', Connection: 'close' }
      });
      assert.equal(invalidSession.status, 401);
    });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
