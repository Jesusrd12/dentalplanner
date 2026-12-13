const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return res.status(400).json({ error: 'Ingrese correo y contraseña.' });
    }

    const [users] = await pool.execute(
      `SELECT u.id, u.email, u.password_hash, u.nombres, u.apellidos, r.nombre AS role
       FROM Usuario u
       INNER JOIN Rol r ON r.id = u.rol_id
       WHERE u.email = ? AND u.activo = 1 AND r.activo = 1`,
      [email.trim().toLowerCase()]
    );
    const user = users[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }

    const token = jwt.sign(
      { role: user.role },
      process.env.JWT_SECRET,
      {
        algorithm: 'HS256',
        subject: String(user.id),
        expiresIn: process.env.JWT_EXPIRES_IN || '8h'
      }
    );

    await pool.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'LOGIN', 'Usuario', ?, ?)`,
      [user.id, user.id, JSON.stringify({ source: 'login' })]
    );

    return res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        nombre: `${user.nombres} ${user.apellidos}`,
        role: user.role
      }
    });
  } catch (error) {
    return next(error);
  }
}

async function getCurrentUser(req, res, next) {
  try {
    const [users] = await pool.execute(
      `SELECT u.id, u.email, u.nombres, u.apellidos, r.nombre AS role
       FROM Usuario u
       INNER JOIN Rol r ON r.id = u.rol_id
       WHERE u.id = ? AND u.activo = 1 AND r.activo = 1`,
      [req.user.sub]
    );
    const user = users[0];
    if (!user) {
      return res.status(401).json({ error: 'La sesión ya no es válida.' });
    }

    return res.json({
      user: {
        id: user.id,
        email: user.email,
        nombre: `${user.nombres} ${user.apellidos}`,
        role: user.role
      }
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { login, getCurrentUser };
