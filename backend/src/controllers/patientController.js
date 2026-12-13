const pool = require('../config/db');

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validatePatientInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  const dni = typeof body.dni === 'string' ? body.dni.trim() : '';
  const nombres = typeof body.nombres === 'string' ? body.nombres.trim() : '';
  const apellidos = typeof body.apellidos === 'string' ? body.apellidos.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const telefono = body.telefono == null || body.telefono === '' ? null : body.telefono;
  const fechaNacimiento = body.fecha_nacimiento == null || body.fecha_nacimiento === ''
    ? null
    : body.fecha_nacimiento;

  if (!/^[0-9]{8}$/.test(dni)) {
    return { error: 'El DNI debe contener exactamente 8 dígitos numéricos.' };
  }
  if (!nombres || nombres.length > 100) {
    return { error: 'Los nombres son obligatorios y no pueden superar 100 caracteres.' };
  }
  if (!apellidos || apellidos.length > 100) {
    return { error: 'Los apellidos son obligatorios y no pueden superar 100 caracteres.' };
  }
  if (!email || email.length > 190 || !emailPattern.test(email)) {
    return { error: 'Ingrese un correo electrónico válido de hasta 190 caracteres.' };
  }
  if (typeof telefono !== 'string' && telefono !== null) {
    return { error: 'El teléfono debe ser texto.' };
  }
  if (telefono && telefono.trim().length > 30) {
    return { error: 'El teléfono no puede superar 30 caracteres.' };
  }
  if (fechaNacimiento !== null) {
    if (typeof fechaNacimiento !== 'string'
      || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(fechaNacimiento)
      || Number.isNaN(Date.parse(`${fechaNacimiento}T00:00:00Z`))
      || new Date(`${fechaNacimiento}T00:00:00Z`).toISOString().slice(0, 10) !== fechaNacimiento) {
      return { error: 'La fecha de nacimiento debe tener una fecha válida en formato AAAA-MM-DD.' };
    }
  }

  return {
    value: {
      dni,
      nombres,
      apellidos,
      email,
      telefono: telefono && telefono.trim() ? telefono.trim() : null,
      fechaNacimiento
    }
  };
}

async function listPatients(req, res, next) {
  try {
    const [patients] = await pool.execute(
      `SELECT id, dni, nombres, apellidos, telefono, email, fecha_nacimiento
       FROM Paciente WHERE activo = 1 ORDER BY apellidos, nombres`
    );
    return res.json(patients);
  } catch (error) {
    return next(error);
  }
}

async function getPatientByDni(req, res, next) {
  const { dni } = req.params;
  if (!/^[0-9]{8}$/.test(dni)) {
    return res.status(400).json({ error: 'El DNI debe contener exactamente 8 dígitos numéricos.' });
  }

  try {
    const [patients] = await pool.execute(
      `SELECT id, dni, nombres, apellidos, telefono, email, fecha_nacimiento
       FROM Paciente WHERE dni = ? AND activo = 1 LIMIT 1`,
      [dni]
    );
    if (!patients.length) {
      return res.status(404).json({ error: 'No se encontró un paciente activo con ese DNI.' });
    }
    return res.json(patients[0]);
  } catch (error) {
    return next(error);
  }
}

async function createPatient(req, res, next) {
  const validation = validatePatientInput(req.body);
  if (validation.error) {
    return res.status(400).json({ error: validation.error });
  }

  let connection;
  let transactionStarted = false;
  try {
    const patient = validation.value;
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const [result] = await connection.execute(
      `INSERT INTO Paciente (dni, nombres, apellidos, telefono, email, fecha_nacimiento)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        patient.dni,
        patient.nombres,
        patient.apellidos,
        patient.telefono,
        patient.email,
        patient.fechaNacimiento
      ]
    );
    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'CREATE', 'Paciente', ?, ?)`,
      [req.user.sub, result.insertId, JSON.stringify({ source: 'patient-registration' })]
    );
    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({ id: result.insertId, message: 'Paciente creado.' });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        return next(rollbackError);
      }
    }
    if (error.code === 'ER_DUP_ENTRY') {
      const duplicateField = error.message && error.message.includes('uq_paciente_email')
        ? 'correo electrónico'
        : error.message && error.message.includes('uq_paciente_dni')
          ? 'DNI'
          : 'DNI o correo electrónico';
      return res.status(409).json({ error: `Ya existe un paciente con ese ${duplicateField}.` });
    }
    return next(error);
  } finally {
    if (connection) connection.release();
  }
}

module.exports = { listPatients, getPatientByDni, createPatient, validatePatientInput };
