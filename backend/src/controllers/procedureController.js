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

function validateProcedureInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  const atencionClinicaId = parseId(body.atencion_clinica_id);
  if (!atencionClinicaId) {
    return { error: 'La atención clínica es obligatoria y debe ser válida.' };
  }

  const rawPlanId = body.plan_tratamiento_id;
  let planTratamientoId = null;
  if (rawPlanId !== undefined && rawPlanId !== null && rawPlanId !== '') {
    planTratamientoId = parseId(rawPlanId);
    if (!planTratamientoId) {
      return { error: 'El plan de tratamiento indicado no es válido.' };
    }
  }

  const procedimiento = typeof body.procedimiento === 'string' ? body.procedimiento.trim() : '';
  if (!procedimiento || procedimiento.length > 255) {
    return { error: 'El procedimiento realizado es obligatorio y no puede superar 255 caracteres.' };
  }

  let fechaProcedimiento = null;
  if (body.fecha_procedimiento !== undefined && body.fecha_procedimiento !== null && body.fecha_procedimiento !== '') {
    fechaProcedimiento = normalizeDateTime(body.fecha_procedimiento);
    if (!fechaProcedimiento) {
      return { error: 'La fecha del procedimiento debe tener un formato válido AAAA-MM-DDTHH:mm.' };
    }
  }

  const rawDetalle = body.detalle == null || body.detalle === '' ? null : body.detalle;
  if (rawDetalle !== null && typeof rawDetalle !== 'string') {
    return { error: 'El detalle debe ser texto.' };
  }
  const detalle = rawDetalle && rawDetalle.trim() ? rawDetalle.trim() : null;
  if (detalle && detalle.length > 5000) {
    return { error: 'El detalle no puede superar 5000 caracteres.' };
  }

  const rawObservaciones = body.observaciones == null || body.observaciones === ''
    ? null
    : body.observaciones;
  if (rawObservaciones !== null && typeof rawObservaciones !== 'string') {
    return { error: 'Las observaciones deben ser texto.' };
  }
  const observaciones = rawObservaciones && rawObservaciones.trim()
    ? rawObservaciones.trim()
    : null;
  if (observaciones && observaciones.length > 5000) {
    return { error: 'Las observaciones no pueden superar 5000 caracteres.' };
  }

  return {
    value: {
      atencionClinicaId,
      planTratamientoId,
      procedimiento,
      fechaProcedimiento,
      detalle,
      observaciones
    }
  };
}

async function listProcedureOptions(req, res, next) {
  try {
    const [attentions] = await pool.execute(
      `SELECT a.id, a.paciente_id, a.fecha_atencion, a.motivo_consulta,
              p.dni AS paciente_dni,
              CONCAT(p.nombres, ' ', p.apellidos) AS paciente
       FROM Atencion_clinica a
       INNER JOIN Odontologo o ON o.id = a.odontologo_id
       INNER JOIN Paciente p ON p.id = a.paciente_id
       WHERE a.activo = 1 AND o.activo = 1 AND o.usuario_id = ?
       ORDER BY a.fecha_atencion DESC, a.id DESC`,
      [req.user.sub]
    );
    const [plans] = await pool.execute(
      `SELECT pt.id, pt.atencion_clinica_id, pt.paciente_id, pt.diagnostico,
              pt.plan_propuesto, pt.estado, pt.version
       FROM Plan_tratamiento pt
       INNER JOIN Odontologo o ON o.id = pt.odontologo_id
       WHERE pt.activo = 1 AND o.activo = 1 AND o.usuario_id = ?
       ORDER BY pt.creado_en DESC, pt.id DESC`,
      [req.user.sub]
    );
    return res.json({ attentions, plans });
  } catch (error) {
    return next(error);
  }
}

async function listProcedures(req, res, next) {
  try {
    const params = [req.user.sub];
    let attentionFilter = '';

    if (req.query && req.query.atencion_clinica_id !== undefined && req.query.atencion_clinica_id !== '') {
      const atencionId = parseId(req.query.atencion_clinica_id);
      if (!atencionId) {
        return res.status(400).json({ error: 'El filtro de atención clínica no es válido.' });
      }
      attentionFilter = ' AND pc.atencion_clinica_id = ?';
      params.push(atencionId);
    }

    const [procedures] = await pool.execute(
      `SELECT pc.id, pc.atencion_clinica_id, pc.plan_tratamiento_id, pc.odontologo_id,
              pc.fecha_procedimiento, pc.procedimiento, pc.detalle, pc.observaciones,
              pc.creado_en,
              a.fecha_atencion,
              p.id AS paciente_id,
              p.dni AS paciente_dni,
              CONCAT(p.nombres, ' ', p.apellidos) AS paciente,
              pt.diagnostico AS plan_diagnostico
       FROM Procedimiento_clinico pc
       INNER JOIN Atencion_clinica a ON a.id = pc.atencion_clinica_id
       INNER JOIN Paciente p ON p.id = a.paciente_id
       INNER JOIN Odontologo o ON o.id = pc.odontologo_id
       LEFT JOIN Plan_tratamiento pt ON pt.id = pc.plan_tratamiento_id
       WHERE pc.activo = 1 AND o.activo = 1 AND o.usuario_id = ?${attentionFilter}
       ORDER BY pc.fecha_procedimiento DESC, pc.id DESC`,
      params
    );
    return res.json(procedures);
  } catch (error) {
    return next(error);
  }
}

async function createProcedure(req, res, next) {
  const validation = validateProcedureInput(req.body);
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

    const [attentions] = await connection.execute(
      `SELECT id, paciente_id, odontologo_id, activo
       FROM Atencion_clinica
       WHERE id = ? FOR UPDATE`,
      [input.atencionClinicaId]
    );
    if (!attentions.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'No se encontró la atención clínica.' });
    }
    if (Number(attentions[0].activo) !== 1) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({ error: 'La atención clínica está inactiva.' });
    }
    if (Number(attentions[0].odontologo_id) !== Number(odontologistId)) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(403).json({ error: 'No tiene permisos para registrar procedimientos en esta atención.' });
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
        return res.status(409).json({ error: 'El plan de tratamiento indicado está inactivo.' });
      }
      if (Number(plans[0].paciente_id) !== Number(attentions[0].paciente_id)) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(409).json({ error: 'El plan de tratamiento no corresponde al paciente de la atención.' });
      }
    }

    const insertSql = input.fechaProcedimiento
      ? `INSERT INTO Procedimiento_clinico
           (atencion_clinica_id, plan_tratamiento_id, odontologo_id, fecha_procedimiento, procedimiento, detalle, observaciones, creado_por, actualizado_por)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      : `INSERT INTO Procedimiento_clinico
           (atencion_clinica_id, plan_tratamiento_id, odontologo_id, procedimiento, detalle, observaciones, creado_por, actualizado_por)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;

    const insertParams = input.fechaProcedimiento
      ? [
          input.atencionClinicaId,
          input.planTratamientoId,
          odontologistId,
          input.fechaProcedimiento,
          input.procedimiento,
          input.detalle,
          input.observaciones,
          req.user.sub,
          req.user.sub
        ]
      : [
          input.atencionClinicaId,
          input.planTratamientoId,
          odontologistId,
          input.procedimiento,
          input.detalle,
          input.observaciones,
          req.user.sub,
          req.user.sub
        ];

    const [result] = await connection.execute(insertSql, insertParams);

    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'CREATE', 'Procedimiento_clinico', ?, ?)`,
      [
        req.user.sub,
        result.insertId,
        JSON.stringify({
          source: 'pb06-clinical-procedure',
          atencion_clinica_id: input.atencionClinicaId,
          plan_tratamiento_id: input.planTratamientoId,
          odontologo_id: odontologistId,
          procedimiento: input.procedimiento
        })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({
      id: result.insertId,
      atencion_clinica_id: input.atencionClinicaId,
      plan_tratamiento_id: input.planTratamientoId,
      message: 'Procedimiento clínico y observaciones registrados.'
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
  listProcedureOptions,
  listProcedures,
  createProcedure,
  validateProcedureInput
};
