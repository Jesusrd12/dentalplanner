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

function validateFollowUpInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  const pacienteId = parseId(body.paciente_id);
  const consultorioId = parseId(body.consultorio_id);
  if (!pacienteId || !consultorioId) {
    return { error: 'Paciente y consultorio/sillón son obligatorios y deben ser válidos.' };
  }

  const inicio = normalizeDateTime(body.inicio);
  const fin = normalizeDateTime(body.fin);
  if (!inicio || !fin) {
    return { error: 'El inicio y el fin deben ser fechas válidas en formato AAAA-MM-DDTHH:mm.' };
  }
  if (fin <= inicio) {
    return { error: 'La hora de fin debe ser posterior al inicio.' };
  }

  const rawMotivo = body.motivo == null || body.motivo === '' ? 'Cita de continuidad' : body.motivo;
  if (typeof rawMotivo !== 'string' || rawMotivo.trim().length > 255) {
    return { error: 'El motivo debe ser texto de hasta 255 caracteres.' };
  }

  return {
    value: {
      pacienteId,
      consultorioId,
      inicio,
      fin,
      motivo: rawMotivo.trim() || 'Cita de continuidad'
    }
  };
}

function validateDischargeInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  const pacienteId = parseId(body.paciente_id);
  if (!pacienteId) {
    return { error: 'El paciente es obligatorio y debe ser válido.' };
  }

  let planTratamientoId = null;
  if (body.plan_tratamiento_id !== undefined && body.plan_tratamiento_id !== null && body.plan_tratamiento_id !== '') {
    planTratamientoId = parseId(body.plan_tratamiento_id);
    if (!planTratamientoId) {
      return { error: 'El plan de tratamiento indicado no es válido.' };
    }
  }

  const motivoAlta = typeof body.motivo_alta === 'string' ? body.motivo_alta.trim() : '';
  if (!motivoAlta || motivoAlta.length > 255) {
    return { error: 'El motivo del alta es obligatorio y no puede superar 255 caracteres.' };
  }

  const rawObs = body.observaciones == null || body.observaciones === '' ? null : body.observaciones;
  if (rawObs !== null && typeof rawObs !== 'string') {
    return { error: 'Las observaciones deben ser texto.' };
  }
  const observaciones = rawObs && rawObs.trim() ? rawObs.trim() : null;
  if (observaciones && observaciones.length > 5000) {
    return { error: 'Las observaciones no pueden superar 5000 caracteres.' };
  }

  return {
    value: {
      pacienteId,
      planTratamientoId,
      motivoAlta,
      observaciones
    }
  };
}

async function listContinuityOptions(req, res, next) {
  try {
    const [[patients], [chairs], [plans], [discharges]] = await Promise.all([
      pool.execute(
        `SELECT id, dni, nombres, apellidos
         FROM Paciente
         WHERE activo = 1
         ORDER BY apellidos, nombres`
      ),
      pool.execute(
        `SELECT id, codigo, nombre
         FROM Consultorio_sillon
         WHERE activo = 1
         ORDER BY codigo`
      ),
      pool.execute(
        `SELECT pt.id, pt.paciente_id, pt.diagnostico, pt.estado, pt.version
         FROM Plan_tratamiento pt
         INNER JOIN Odontologo o ON o.id = pt.odontologo_id
         WHERE pt.activo = 1 AND pt.es_actual = 1 AND o.activo = 1 AND o.usuario_id = ?
         ORDER BY pt.creado_en DESC, pt.id DESC`,
        [req.user.sub]
      ),
      pool.execute(
        `SELECT al.id, al.paciente_id, al.plan_tratamiento_id, al.fecha_alta,
                al.motivo_alta, al.observaciones,
                p.dni AS paciente_dni,
                CONCAT(p.nombres, ' ', p.apellidos) AS paciente
         FROM Alta_clinica al
         INNER JOIN Paciente p ON p.id = al.paciente_id
         INNER JOIN Odontologo o ON o.id = al.odontologo_id
         WHERE al.activo = 1 AND o.activo = 1 AND o.usuario_id = ?
         ORDER BY al.fecha_alta DESC, al.id DESC`,
        [req.user.sub]
      )
    ]);

    return res.json({ patients, chairs, plans, discharges });
  } catch (error) {
    return next(error);
  }
}

async function scheduleFollowUpAppointment(req, res, next) {
  const validation = validateFollowUpInput(req.body);
  if (validation.error) {
    return res.status(400).json({ error: validation.error });
  }

  let connection;
  let transactionStarted = false;
  try {
    const input = validation.value;
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [odontologists] = await connection.execute(
      `SELECT o.id, o.activo, u.activo AS usuario_activo, r.activo AS rol_activo
       FROM Odontologo o
       INNER JOIN Usuario u ON u.id = o.usuario_id
       INNER JOIN Rol r ON r.id = u.rol_id
       WHERE o.usuario_id = ? AND r.nombre = 'odontologo'
       LIMIT 1 FOR UPDATE`,
      [req.user.sub]
    );
    if (!odontologists.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'No se encontró el perfil de odontólogo para este usuario.' });
    }
    if ([odontologists[0].activo, odontologists[0].usuario_activo, odontologists[0].rol_activo]
      .some((active) => Number(active) !== 1)) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({ error: 'El perfil de odontólogo está inactivo.' });
    }
    const odontologistId = odontologists[0].id;

    const [patients] = await connection.execute(
      `SELECT id, activo FROM Paciente WHERE id = ? FOR UPDATE`,
      [input.pacienteId]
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

    const [chairs] = await connection.execute(
      `SELECT id, activo FROM Consultorio_sillon WHERE id = ? FOR UPDATE`,
      [input.consultorioId]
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
      [input.fin, input.inicio, odontologistId, input.consultorioId]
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
      [input.fin, input.inicio, input.consultorioId, odontologistId]
    );
    if (blockConflicts.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({
        error: 'El consultorio o el odontólogo tiene un bloqueo en ese horario.'
      });
    }

    const [result] = await connection.execute(
      `INSERT INTO Cita
         (paciente_id, odontologo_id, consultorio_id, creado_por, inicio, fin, motivo)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        input.pacienteId,
        odontologistId,
        input.consultorioId,
        req.user.sub,
        input.inicio,
        input.fin,
        input.motivo
      ]
    );

    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'CREATE', 'Cita', ?, ?)`,
      [
        req.user.sub,
        result.insertId,
        JSON.stringify({
          source: 'pb12-followup-appointment',
          paciente_id: input.pacienteId,
          odontologo_id: odontologistId,
          consultorio_id: input.consultorioId,
          inicio: input.inicio,
          fin: input.fin
        })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({
      id: result.insertId,
      message: 'Siguiente cita de continuidad programada.'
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

async function registerDischarge(req, res, next) {
  const validation = validateDischargeInput(req.body);
  if (validation.error) {
    return res.status(400).json({ error: validation.error });
  }

  let connection;
  let transactionStarted = false;
  try {
    const input = validation.value;
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [odontologists] = await connection.execute(
      `SELECT o.id, o.activo, u.activo AS usuario_activo, r.activo AS rol_activo
       FROM Odontologo o
       INNER JOIN Usuario u ON u.id = o.usuario_id
       INNER JOIN Rol r ON r.id = u.rol_id
       WHERE o.usuario_id = ? AND r.nombre = 'odontologo'
       LIMIT 1 FOR UPDATE`,
      [req.user.sub]
    );
    if (!odontologists.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'No se encontró el perfil de odontólogo para este usuario.' });
    }
    if ([odontologists[0].activo, odontologists[0].usuario_activo, odontologists[0].rol_activo]
      .some((active) => Number(active) !== 1)) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({ error: 'El perfil de odontólogo está inactivo.' });
    }
    const odontologistId = odontologists[0].id;

    const [patients] = await connection.execute(
      `SELECT id, activo FROM Paciente WHERE id = ? FOR UPDATE`,
      [input.pacienteId]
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

    if (input.planTratamientoId) {
      const [plans] = await connection.execute(
        `SELECT id, paciente_id, odontologo_id, activo
         FROM Plan_tratamiento
         WHERE id = ? FOR UPDATE`,
        [input.planTratamientoId]
      );
      if (!plans.length) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(404).json({ error: 'No se encontró el plan de tratamiento indicado.' });
      }
      if (Number(plans[0].activo) !== 1) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(409).json({ error: 'El plan de tratamiento está inactivo.' });
      }
      if (Number(plans[0].odontologo_id) !== Number(odontologistId)) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(403).json({ error: 'No tiene permisos sobre este plan de tratamiento.' });
      }
      if (Number(plans[0].paciente_id) !== input.pacienteId) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(409).json({ error: 'El plan de tratamiento no corresponde al paciente.' });
      }

      await connection.execute(
        `UPDATE Plan_tratamiento SET estado = 'finalizado', actualizado_por = ? WHERE id = ?`,
        [req.user.sub, input.planTratamientoId]
      );
    }

    const [result] = await connection.execute(
      `INSERT INTO Alta_clinica
         (paciente_id, odontologo_id, plan_tratamiento_id, motivo_alta, observaciones, creado_por, actualizado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        input.pacienteId,
        odontologistId,
        input.planTratamientoId,
        input.motivoAlta,
        input.observaciones,
        req.user.sub,
        req.user.sub
      ]
    );

    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'CREATE', 'Alta_clinica', ?, ?)`,
      [
        req.user.sub,
        result.insertId,
        JSON.stringify({
          source: 'pb12-clinical-discharge',
          paciente_id: input.pacienteId,
          plan_tratamiento_id: input.planTratamientoId,
          motivo_alta: input.motivoAlta
        })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({
      id: result.insertId,
      message: 'Alta clínica registrada correctamente.'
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
  listContinuityOptions,
  scheduleFollowUpAppointment,
  registerDischarge,
  validateFollowUpInput,
  validateDischargeInput
};
