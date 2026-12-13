const bcrypt = require('bcrypt');
const pool = require('../config/db');

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validateOdontologistInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  const nombres = typeof body.nombres === 'string' ? body.nombres.trim() : '';
  const apellidos = typeof body.apellidos === 'string' ? body.apellidos.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const registroProfesional = typeof body.registro_profesional === 'string'
    ? body.registro_profesional.trim()
    : '';
  const especialidad = body.especialidad == null || body.especialidad === ''
    ? null
    : body.especialidad;
  const telefono = body.telefono == null || body.telefono === '' ? null : body.telefono;
  const password = body.password;

  if (!nombres || nombres.length > 100) {
    return { error: 'Los nombres son obligatorios y no pueden superar 100 caracteres.' };
  }
  if (!apellidos || apellidos.length > 100) {
    return { error: 'Los apellidos son obligatorios y no pueden superar 100 caracteres.' };
  }
  if (!email || email.length > 190 || !emailPattern.test(email)) {
    return { error: 'Ingrese un correo electrónico válido de hasta 190 caracteres.' };
  }
  if (!registroProfesional || registroProfesional.length > 80) {
    return { error: 'El registro COP es obligatorio y no puede superar 80 caracteres.' };
  }
  if (typeof password !== 'string'
    || password.length < 8
    || Buffer.byteLength(password, 'utf8') > 72) {
    return { error: 'La contraseña debe tener entre 8 y 72 bytes.' };
  }
  if (typeof especialidad !== 'string' && especialidad !== null) {
    return { error: 'La especialidad debe ser texto.' };
  }
  if (especialidad && especialidad.trim().length > 120) {
    return { error: 'La especialidad no puede superar 120 caracteres.' };
  }
  if (typeof telefono !== 'string' && telefono !== null) {
    return { error: 'El teléfono debe ser texto.' };
  }
  if (telefono && telefono.trim().length > 30) {
    return { error: 'El teléfono no puede superar 30 caracteres.' };
  }

  return {
    value: {
      nombres,
      apellidos,
      email,
      registroProfesional,
      especialidad: especialidad && especialidad.trim() ? especialidad.trim() : null,
      telefono: telefono && telefono.trim() ? telefono.trim() : null,
      password
    }
  };
}

async function listOdontologists(req, res, next) {
  try {
    const [odontologists] = await pool.execute(
      `SELECT o.id, o.registro_profesional, o.especialidad,
              u.id AS usuario_id, u.email, u.nombres, u.apellidos
       FROM Odontologo o
       INNER JOIN Usuario u ON u.id = o.usuario_id
       INNER JOIN Rol r ON r.id = u.rol_id
       WHERE o.activo = 1 AND u.activo = 1 AND r.activo = 1 AND r.nombre = 'odontologo'
       ORDER BY u.apellidos, u.nombres`
    );
    return res.json(odontologists);
  } catch (error) {
    return next(error);
  }
}

async function createOdontologist(req, res, next) {
  const validation = validateOdontologistInput(req.body);
  if (validation.error) {
    return res.status(400).json({ error: validation.error });
  }

  let connection;
  let transactionStarted = false;
  try {
    const odontologist = validation.value;
    const passwordHash = await bcrypt.hash(odontologist.password, 12);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [roles] = await connection.execute(
      `SELECT id FROM Rol WHERE nombre = 'odontologo' AND activo = 1 LIMIT 1`
    );
    if (!roles.length) {
      throw new Error('No existe un rol activo para odontólogo.');
    }

    const [userResult] = await connection.execute(
      `INSERT INTO Usuario (rol_id, email, password_hash, nombres, apellidos, telefono)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        roles[0].id,
        odontologist.email,
        passwordHash,
        odontologist.nombres,
        odontologist.apellidos,
        odontologist.telefono
      ]
    );
    const [odontologistResult] = await connection.execute(
      `INSERT INTO Odontologo (usuario_id, registro_profesional, especialidad)
       VALUES (?, ?, ?)`,
      [userResult.insertId, odontologist.registroProfesional, odontologist.especialidad]
    );
    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'CREATE', 'Odontologo', ?, ?)`,
      [
        req.user.sub,
        odontologistResult.insertId,
        JSON.stringify({ source: 'odontologist-registration', usuario_id: userResult.insertId })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({
      id: odontologistResult.insertId,
      usuario_id: userResult.insertId,
      message: 'Odontólogo registrado.'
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
      const duplicateField = error.message && error.message.includes('uq_usuario_email')
        ? 'correo electrónico'
        : error.message && error.message.includes('uq_odontologo_registro_profesional')
          ? 'registro COP'
          : 'correo electrónico o registro COP';
      return res.status(409).json({ error: `Ya existe un odontólogo con ese ${duplicateField}.` });
    }
    return next(error);
  } finally {
    if (connection) connection.release();
  }
}

module.exports = { listOdontologists, createOdontologist, validateOdontologistInput };
