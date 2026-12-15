const pool = require('../config/db');
const normalizeDateTime = require('../utils/dateTime');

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

function validateAppointmentInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  const pacienteId = parseId(body.paciente_id);
  const odontologoId = parseId(body.odontologo_id);
  const consultorioId = parseId(body.consultorio_id);
  if (!pacienteId || !odontologoId || !consultorioId) {
    return {
      error: 'Paciente, odontólogo y consultorio/sillón son obligatorios y deben ser válidos.'
    };
  }

  const inicio = normalizeDateTime(body.inicio);
  const fin = normalizeDateTime(body.fin);
  if (!inicio || !fin) {
    return { error: 'El inicio y el fin deben ser fechas válidas en formato AAAA-MM-DDTHH:mm.' };
  }
  if (fin <= inicio) {
    return { error: 'La hora de fin debe ser posterior al inicio.' };
  }

  const motivo = body.motivo == null || body.motivo === '' ? null : body.motivo;
  if (motivo !== null
    && (typeof motivo !== 'string' || motivo.trim().length > 255)) {
    return { error: 'El motivo debe ser texto de hasta 255 caracteres.' };
  }

  return {
    value: {
      pacienteId,
      odontologoId,
      consultorioId,
      inicio,
      fin,
      motivo: motivo && motivo.trim() ? motivo.trim() : null
    }
  };
}

async function listAppointments(req, res, next) {
  try {
    const filters = [];
    const params = [];

    if (req.user.role === 'odontologo') {
      filters.push(' AND o.usuario_id = ?');
      params.push(req.user.sub);
    }

    if (req.query && req.query.fecha !== undefined && req.query.fecha !== '') {
      const fecha = String(req.query.fecha).trim();
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(fecha)
        || Number.isNaN(Date.parse(`${fecha}T00:00:00Z`))
        || new Date(`${fecha}T00:00:00Z`).toISOString().slice(0, 10) !== fecha) {
        return res.status(400).json({ error: 'La fecha de filtro debe tener formato válido AAAA-MM-DD.' });
      }
      filters.push(' AND DATE(c.inicio) = ?');
      params.push(fecha);
    }

    const [appointments] = await pool.execute(
      `SELECT c.id, c.inicio, c.fin, c.estado, c.motivo,
              p.id AS paciente_id, CONCAT(p.nombres, ' ', p.apellidos) AS paciente,
              o.id AS odontologo_id, CONCAT(u.nombres, ' ', u.apellidos) AS odontologo,
              s.id AS consultorio_id, s.nombre AS consultorio
       FROM Cita c
       INNER JOIN Paciente p ON p.id = c.paciente_id
       INNER JOIN Odontologo o ON o.id = c.odontologo_id
       INNER JOIN Usuario u ON u.id = o.usuario_id
       INNER JOIN Consultorio_sillon s ON s.id = c.consultorio_id
       WHERE c.activo = 1${filters.join('')}
       ORDER BY c.inicio`,
      params
    );
    return res.json(appointments);
  } catch (error) {
    return next(error);
  }
}

async function createAppointment(req, res, next) {
  const validation = validateAppointmentInput(req.body);
  if (validation.error) {
    return res.status(400).json({ error: validation.error });
  }

  let connection;
  let transactionStarted = false;
  try {
    const appointment = validation.value;
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [patients] = await connection.execute(
      `SELECT id, activo FROM Paciente WHERE id = ? FOR UPDATE`,
      [appointment.pacienteId]
    );
    if (!patients.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'No se encontró el paciente.' });
    }
    if (Number(patients[0].activo) !== 1) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({ error: 'El paciente está inactivo.' });
    }

    const [odontologists] = await connection.execute(
      `SELECT o.id, o.activo, u.activo AS usuario_activo, r.activo AS rol_activo
       FROM Odontologo o
       INNER JOIN Usuario u ON u.id = o.usuario_id
       INNER JOIN Rol r ON r.id = u.rol_id
       WHERE o.id = ? AND r.nombre = 'odontologo'
       FOR UPDATE`,
      [appointment.odontologoId]
    );
    if (!odontologists.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'No se encontró el odontólogo.' });
    }
    if ([odontologists[0].activo, odontologists[0].usuario_activo, odontologists[0].rol_activo]
      .some((active) => Number(active) !== 1)) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({ error: 'El odontólogo está inactivo.' });
    }

    const [chairs] = await connection.execute(
      `SELECT id, activo FROM Consultorio_sillon WHERE id = ? FOR UPDATE`,
      [appointment.consultorioId]
    );
    if (!chairs.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'No se encontró el consultorio/sillón.' });
    }
    if (Number(chairs[0].activo) !== 1) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({ error: 'El consultorio/sillón está inactivo.' });
    }

    const [conflicts] = await connection.execute(
      `SELECT id FROM Cita
       WHERE activo = 1 AND estado NOT IN ('cancelada', 'no_asistio')
         AND inicio < ? AND fin > ?
         AND (odontologo_id = ? OR consultorio_id = ?)
       LIMIT 1 FOR UPDATE`,
      [
        appointment.fin,
        appointment.inicio,
        appointment.odontologoId,
        appointment.consultorioId
      ]
    );
    if (conflicts.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({
        error: 'El odontólogo o el consultorio ya tiene una cita en ese horario.'
      });
    }

    const [blockConflicts] = await connection.execute(
      `SELECT id FROM Bloqueo_horario
       WHERE activo = 1 AND inicio < ? AND fin > ?
         AND (consultorio_id = ? OR odontologo_id = ?)
       LIMIT 1 FOR UPDATE`,
      [
        appointment.fin,
        appointment.inicio,
        appointment.consultorioId,
        appointment.odontologoId
      ]
    );
    if (blockConflicts.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({ error: 'El consultorio o el odontólogo tiene un bloqueo en ese horario.' });
    }

    const [result] = await connection.execute(
      `INSERT INTO Cita
         (paciente_id, odontologo_id, consultorio_id, creado_por, inicio, fin, motivo)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        appointment.pacienteId,
        appointment.odontologoId,
        appointment.consultorioId,
        req.user.sub,
        appointment.inicio,
        appointment.fin,
        appointment.motivo
      ]
    );
    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'CREATE', 'Cita', ?, ?)`,
      [
        req.user.sub,
        result.insertId,
        JSON.stringify({
          source: 'appointment-scheduling',
          paciente_id: appointment.pacienteId,
          odontologo_id: appointment.odontologoId,
          consultorio_id: appointment.consultorioId,
          inicio: appointment.inicio,
          fin: appointment.fin
        })
      ]
    );
    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({ id: result.insertId, message: 'Cita creada.' });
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

const ALLOWED_APPOINTMENT_STATES = [
  'programada',
  'confirmada',
  'completada',
  'cancelada',
  'no_asistio'
];

function validateAppointmentStatusInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  let estado = typeof body.estado === 'string' ? body.estado.trim().toLowerCase() : '';
  if (estado === 'no asistió' || estado === 'no asistio') {
    estado = 'no_asistio';
  }
  if (!ALLOWED_APPOINTMENT_STATES.includes(estado)) {
    return {
      error: 'El estado debe ser programada, confirmada, completada, cancelada o no_asistio.'
    };
  }

  return { value: { estado } };
}

async function updateAppointmentStatus(req, res, next) {
  const appointmentId = parseId(req.params.id);
  if (!appointmentId) {
    return res.status(400).json({ error: 'El identificador de la cita no es válido.' });
  }

  const validation = validateAppointmentStatusInput(req.body);
  if (validation.error) {
    return res.status(400).json({ error: validation.error });
  }

  let connection;
  let transactionStarted = false;
  try {
    const nextState = validation.value.estado;
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [appointments] = await connection.execute(
      `SELECT id, estado, activo FROM Cita WHERE id = ? FOR UPDATE`,
      [appointmentId]
    );
    if (!appointments.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'No se encontró la cita.' });
    }
    if (Number(appointments[0].activo) !== 1) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({ error: 'La cita está inactiva.' });
    }

    const previousState = appointments[0].estado;
    await connection.execute(
      `UPDATE Cita SET estado = ? WHERE id = ?`,
      [nextState, appointmentId]
    );
    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'STATUS_CHANGE', 'Cita', ?, ?)`,
      [
        req.user.sub,
        appointmentId,
        JSON.stringify({
          source: 'pb13-appointment-status',
          estado_anterior: previousState,
          estado_nuevo: nextState
        })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.json({
      id: appointmentId,
      estado: nextState,
      message: 'Estado de la cita actualizado.'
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

module.exports = {
  ALLOWED_APPOINTMENT_STATES,
  listAppointments,
  createAppointment,
  updateAppointmentStatus,
  normalizeDateTime,
  validateAppointmentInput,
  validateAppointmentStatusInput
};
