const bcrypt = require('bcrypt');
const pool = require('../config/db');

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MANAGEABLE_ROLES = ['admin', 'asistente', 'odontologo'];

function parseId(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string' && /^[1-9][0-9]*$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

function validateUserInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  const nombres = typeof body.nombres === 'string' ? body.nombres.trim() : '';
  const apellidos = typeof body.apellidos === 'string' ? body.apellidos.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const rol = typeof body.rol === 'string' ? body.rol.trim().toLowerCase() : '';
  const password = body.password;
  const telefono = body.telefono == null || body.telefono === '' ? null : body.telefono;
  const registroProfesional = typeof body.registro_profesional === 'string'
    ? body.registro_profesional.trim()
    : '';
  const especialidad = body.especialidad == null || body.especialidad === ''
    ? null
    : body.especialidad;

  if (!nombres || nombres.length > 100) {
    return { error: 'Los nombres son obligatorios y no pueden superar 100 caracteres.' };
  }
  if (!apellidos || apellidos.length > 100) {
    return { error: 'Los apellidos son obligatorios y no pueden superar 100 caracteres.' };
  }
  if (!email || email.length > 190 || !emailPattern.test(email)) {
    return { error: 'Ingrese un correo electrónico válido de hasta 190 caracteres.' };
  }
  if (!MANAGEABLE_ROLES.includes(rol)) {
    return { error: 'El rol debe ser admin, asistente u odontologo.' };
  }
  if (typeof password !== 'string'
    || password.length < 8
    || Buffer.byteLength(password, 'utf8') > 72) {
    return { error: 'La contraseña debe tener entre 8 y 72 bytes.' };
  }
  if (telefono !== null && (typeof telefono !== 'string' || telefono.trim().length > 30)) {
    return { error: 'El teléfono debe ser texto de hasta 30 caracteres.' };
  }
  if (rol === 'odontologo' && (!registroProfesional || registroProfesional.length > 80)) {
    return { error: 'Para el rol odontólogo, el registro COP es obligatorio (máximo 80 caracteres).' };
  }
  if (especialidad !== null && (typeof especialidad !== 'string' || especialidad.trim().length > 120)) {
    return { error: 'La especialidad debe ser texto de hasta 120 caracteres.' };
  }

  return {
    value: {
      nombres,
      apellidos,
      email,
      rol,
      password,
      telefono: telefono && telefono.trim() ? telefono.trim() : null,
      registroProfesional: registroProfesional || null,
      especialidad: especialidad && especialidad.trim() ? especialidad.trim() : null
    }
  };
}

async function listUsers(req, res, next) {
  try {
    const [users] = await pool.execute(
      `SELECT u.id, u.email, u.nombres, u.apellidos, u.telefono,
              u.activo, u.creado_en, r.nombre AS rol
       FROM Usuario u
       INNER JOIN Rol r ON r.id = u.rol_id
       ORDER BY u.id DESC`
    );
    return res.json(users);
  } catch (error) {
    return next(error);
  }
}

async function createUser(req, res, next) {
  const validation = validateUserInput(req.body);
  if (validation.error) {
    return res.status(400).json({ error: validation.error });
  }

  let connection;
  let transactionStarted = false;
  try {
    const input = validation.value;
    const passwordHash = await bcrypt.hash(input.password, 12);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [roles] = await connection.execute(
      `SELECT id FROM Rol WHERE nombre = ? AND activo = 1 LIMIT 1`,
      [input.rol]
    );
    if (!roles.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'No se encontró el rol activo solicitado.' });
    }

    const [userResult] = await connection.execute(
      `INSERT INTO Usuario (rol_id, email, password_hash, nombres, apellidos, telefono)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [roles[0].id, input.email, passwordHash, input.nombres, input.apellidos, input.telefono]
    );

    if (input.rol === 'odontologo') {
      await connection.execute(
        `INSERT INTO Odontologo (usuario_id, registro_profesional, especialidad)
         VALUES (?, ?, ?)`,
        [userResult.insertId, input.registroProfesional, input.especialidad]
      );
    }

    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'CREATE', 'Usuario', ?, ?)`,
      [
        req.user.sub,
        userResult.insertId,
        JSON.stringify({ source: 'pb01-user-management', rol: input.rol, email: input.email })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({
      id: userResult.insertId,
      rol: input.rol,
      message: 'Usuario creado correctamente.'
    });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
        transactionStarted = false;
      } catch (rollbackError) {
        return next(rollbackError);
      }
    }
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ya existe un usuario con ese correo o registro COP.' });
    }
    return next(error);
  } finally {
    if (connection) connection.release();
  }
}

async function updateUserStatus(req, res, next) {
  const userId = parseId(req.params.id);
  if (!userId) {
    return res.status(400).json({ error: 'El identificador de usuario no es válido.' });
  }
  if (!req.body || typeof req.body.activo !== 'boolean') {
    return res.status(400).json({ error: 'El estado activo debe ser verdadero o falso.' });
  }
  if (String(userId) === String(req.user.sub) && req.body.activo === false) {
    return res.status(409).json({ error: 'No puede inactivar su propia cuenta de administrador.' });
  }

  let connection;
  let transactionStarted = false;
  try {
    const nextActive = req.body.activo ? 1 : 0;
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [users] = await connection.execute(
      `SELECT id, activo FROM Usuario WHERE id = ? FOR UPDATE`,
      [userId]
    );
    if (!users.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'No se encontró el usuario.' });
    }

    await connection.execute(
      `UPDATE Usuario SET activo = ? WHERE id = ?`,
      [nextActive, userId]
    );
    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, ?, 'Usuario', ?, ?)`,
      [
        req.user.sub,
        nextActive === 1 ? 'ACTIVATE' : 'DEACTIVATE',
        userId,
        JSON.stringify({ source: 'pb01-pb15-user-status', activo: Boolean(nextActive) })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.json({
      id: userId,
      activo: Boolean(nextActive),
      message: nextActive === 1 ? 'Usuario activado.' : 'Usuario inactivado lógicamente.'
    });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
        transactionStarted = false;
      } catch (rollbackError) {
        return next(rollbackError);
      }
    }
    return next(error);
  } finally {
    if (connection) connection.release();
  }
}

async function listAuditLogs(req, res, next) {
  try {
    const [logs] = await pool.execute(
      `SELECT a.id, a.accion, a.entidad, a.entidad_id, a.detalles, a.creado_en,
              u.email AS usuario_email,
              CONCAT(u.nombres, ' ', u.apellidos) AS usuario
       FROM Auditoria_Log a
       LEFT JOIN Usuario u ON u.id = a.usuario_id
       ORDER BY a.id DESC
       LIMIT 50`
    );
    return res.json(logs);
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listUsers,
  createUser,
  updateUserStatus,
  listAuditLogs,
  validateUserInput
};
