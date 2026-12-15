const pool = require('../config/db');
const normalizeDateTime = require('../utils/dateTime');

const ALLOWED_STATES = ['propuesto', 'aceptado', 'rechazado'];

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

function validateConsentInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  const planTratamientoId = parseId(body.plan_tratamiento_id);
  if (!planTratamientoId) {
    return { error: 'El plan de tratamiento es obligatorio y debe ser válido.' };
  }

  const estado = typeof body.estado === 'string' ? body.estado.trim().toLowerCase() : '';
  if (!ALLOWED_STATES.includes(estado)) {
    return { error: 'El estado del consentimiento debe ser propuesto, aceptado o rechazado.' };
  }

  let fechaDecision = null;
  if (body.fecha_decision !== undefined && body.fecha_decision !== null && body.fecha_decision !== '') {
    fechaDecision = normalizeDateTime(body.fecha_decision);
    if (!fechaDecision) {
      return { error: 'La fecha de decisión debe tener un formato válido AAAA-MM-DDTHH:mm.' };
    }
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
      planTratamientoId,
      estado,
      fechaDecision,
      observaciones
    }
  };
}

async function listConsentOptions(req, res, next) {
  try {
    const [plans] = await pool.execute(
      `SELECT pt.id, pt.paciente_id, pt.diagnostico, pt.plan_propuesto,
              pt.estado, pt.version, pt.creado_en,
              p.dni AS paciente_dni,
              CONCAT(p.nombres, ' ', p.apellidos) AS paciente
       FROM Plan_tratamiento pt
       INNER JOIN Odontologo o ON o.id = pt.odontologo_id
       INNER JOIN Paciente p ON p.id = pt.paciente_id
       WHERE pt.activo = 1 AND o.activo = 1 AND o.usuario_id = ?
       ORDER BY pt.creado_en DESC, pt.id DESC`,
      [req.user.sub]
    );
    return res.json({ plans });
  } catch (error) {
    return next(error);
  }
}

async function listConsents(req, res, next) {
  try {
    const params = [req.user.sub];
    let planFilter = '';

    if (req.query && req.query.plan_tratamiento_id !== undefined && req.query.plan_tratamiento_id !== '') {
      const planId = parseId(req.query.plan_tratamiento_id);
      if (!planId) {
        return res.status(400).json({ error: 'El filtro de plan de tratamiento no es válido.' });
      }
      planFilter = ' AND ci.plan_tratamiento_id = ?';
      params.push(planId);
    }

    const [consents] = await pool.execute(
      `SELECT ci.id, ci.plan_tratamiento_id, ci.estado, ci.fecha_decision,
              ci.observaciones, ci.creado_en,
              pt.diagnostico, pt.plan_propuesto, pt.version,
              p.id AS paciente_id, p.dni AS paciente_dni,
              CONCAT(p.nombres, ' ', p.apellidos) AS paciente
       FROM Consentimiento_informado ci
       INNER JOIN Plan_tratamiento pt ON pt.id = ci.plan_tratamiento_id
       INNER JOIN Paciente p ON p.id = pt.paciente_id
       INNER JOIN Odontologo o ON o.id = pt.odontologo_id
       WHERE ci.activo = 1 AND pt.activo = 1 AND o.activo = 1 AND o.usuario_id = ?${planFilter}
       ORDER BY COALESCE(ci.fecha_decision, ci.creado_en) DESC, ci.id DESC`,
      params
    );
    return res.json(consents);
  } catch (error) {
    return next(error);
  }
}

async function createConsent(req, res, next) {
  const validation = validateConsentInput(req.body);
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

    const [plans] = await connection.execute(
      `SELECT id, paciente_id, odontologo_id, estado, activo
       FROM Plan_tratamiento
       WHERE id = ? FOR UPDATE`,
      [input.planTratamientoId]
    );
    if (!plans.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'No se encontró el plan de tratamiento.' });
    }
    if (Number(plans[0].activo) !== 1) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({ error: 'El plan de tratamiento está inactivo.' });
    }
    if (Number(plans[0].odontologo_id) !== Number(odontologistId)) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(403).json({ error: 'No tiene permisos para registrar consentimiento en este plan.' });
    }

    let insertSql;
    let insertParams;
    if (input.fechaDecision) {
      insertSql = `INSERT INTO Consentimiento_informado
                     (plan_tratamiento_id, estado, fecha_decision, observaciones, creado_por, actualizado_por)
                   VALUES (?, ?, ?, ?, ?, ?)`;
      insertParams = [
        input.planTratamientoId,
        input.estado,
        input.fechaDecision,
        input.observaciones,
        req.user.sub,
        req.user.sub
      ];
    } else if (input.estado === 'aceptado' || input.estado === 'rechazado') {
      insertSql = `INSERT INTO Consentimiento_informado
                     (plan_tratamiento_id, estado, fecha_decision, observaciones, creado_por, actualizado_por)
                   VALUES (?, ?, CURRENT_TIMESTAMP, ?, ?, ?)`;
      insertParams = [
        input.planTratamientoId,
        input.estado,
        input.observaciones,
        req.user.sub,
        req.user.sub
      ];
    } else {
      insertSql = `INSERT INTO Consentimiento_informado
                     (plan_tratamiento_id, estado, fecha_decision, observaciones, creado_por, actualizado_por)
                   VALUES (?, ?, NULL, ?, ?, ?)`;
      insertParams = [
        input.planTratamientoId,
        input.estado,
        input.observaciones,
        req.user.sub,
        req.user.sub
      ];
    }

    const [result] = await connection.execute(insertSql, insertParams);

    await connection.execute(
      `UPDATE Plan_tratamiento
       SET estado = ?, actualizado_por = ?
       WHERE id = ?`,
      [input.estado, req.user.sub, input.planTratamientoId]
    );

    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'CREATE', 'Consentimiento_informado', ?, ?)`,
      [
        req.user.sub,
        result.insertId,
        JSON.stringify({
          source: 'pb08-informed-consent',
          plan_tratamiento_id: input.planTratamientoId,
          paciente_id: plans[0].paciente_id,
          estado: input.estado
        })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({
      id: result.insertId,
      plan_tratamiento_id: input.planTratamientoId,
      estado: input.estado,
      message: 'Consentimiento informado registrado.'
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
  ALLOWED_STATES,
  listConsentOptions,
  listConsents,
  createConsent,
  validateConsentInput
};
