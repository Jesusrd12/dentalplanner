const pool = require('../config/db');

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

function validateTreatmentPlanInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  const pacienteId = parseId(body.paciente_id);
  if (!pacienteId) {
    return { error: 'El paciente es obligatorio y debe ser válido.' };
  }

  const rawAttentionId = body.atencion_clinica_id;
  let atencionClinicaId = null;
  if (rawAttentionId !== undefined && rawAttentionId !== null && rawAttentionId !== '') {
    atencionClinicaId = parseId(rawAttentionId);
    if (!atencionClinicaId) {
      return { error: 'La atención clínica indicada no es válida.' };
    }
  }

  const diagnostico = typeof body.diagnostico === 'string' ? body.diagnostico.trim() : '';
  if (!diagnostico || diagnostico.length > 5000) {
    return { error: 'El diagnóstico es obligatorio y no puede superar 5000 caracteres.' };
  }

  const planPropuesto = typeof body.plan_propuesto === 'string' ? body.plan_propuesto.trim() : '';
  if (!planPropuesto || planPropuesto.length > 5000) {
    return { error: 'El plan de tratamiento es obligatorio y no puede superar 5000 caracteres.' };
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
      pacienteId,
      atencionClinicaId,
      diagnostico,
      planPropuesto,
      observaciones
    }
  };
}

async function listTreatmentPlanOptions(req, res, next) {
  try {
    const [patients] = await pool.execute(
      `SELECT id, dni, nombres, apellidos
       FROM Paciente
       WHERE activo = 1
       ORDER BY apellidos, nombres`
    );
    const [attentions] = await pool.execute(
      `SELECT a.id, a.paciente_id, a.fecha_atencion, a.motivo_consulta,
              CONCAT(p.nombres, ' ', p.apellidos) AS paciente
       FROM Atencion_clinica a
       INNER JOIN Odontologo o ON o.id = a.odontologo_id
       INNER JOIN Paciente p ON p.id = a.paciente_id
       WHERE a.activo = 1 AND o.activo = 1 AND o.usuario_id = ?
       ORDER BY a.fecha_atencion DESC, a.id DESC`,
      [req.user.sub]
    );
    return res.json({ patients, attentions });
  } catch (error) {
    return next(error);
  }
}

async function listTreatmentPlans(req, res, next) {
  try {
    const params = [req.user.sub];
    let patientFilter = '';

    if (req.query && req.query.paciente_id !== undefined && req.query.paciente_id !== '') {
      const pacienteId = parseId(req.query.paciente_id);
      if (!pacienteId) {
        return res.status(400).json({ error: 'El filtro de paciente no es válido.' });
      }
      patientFilter = ' AND pt.paciente_id = ?';
      params.push(pacienteId);
    }

    const [plans] = await pool.execute(
      `SELECT pt.id, pt.atencion_clinica_id, pt.paciente_id, pt.odontologo_id,
              pt.diagnostico, pt.plan_propuesto, pt.estado, pt.version,
              pt.observaciones, pt.creado_en,
              p.dni AS paciente_dni,
              CONCAT(p.nombres, ' ', p.apellidos) AS paciente,
              a.fecha_atencion,
              CONCAT(u.nombres, ' ', u.apellidos) AS odontologo
       FROM Plan_tratamiento pt
       INNER JOIN Paciente p ON p.id = pt.paciente_id
       INNER JOIN Atencion_clinica a ON a.id = pt.atencion_clinica_id
       INNER JOIN Odontologo o ON o.id = pt.odontologo_id
       INNER JOIN Usuario u ON u.id = o.usuario_id
       WHERE pt.activo = 1 AND o.activo = 1 AND o.usuario_id = ?${patientFilter}
       ORDER BY pt.creado_en DESC, pt.id DESC`,
      params
    );
    return res.json(plans);
  } catch (error) {
    return next(error);
  }
}

async function createTreatmentPlan(req, res, next) {
  const validation = validateTreatmentPlanInput(req.body);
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
      `SELECT id, dni, activo FROM Paciente WHERE id = ? FOR UPDATE`,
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

    let attentionId = input.atencionClinicaId;
    if (attentionId) {
      const [attentions] = await connection.execute(
        `SELECT id, paciente_id, activo FROM Atencion_clinica WHERE id = ? FOR UPDATE`,
        [attentionId]
      );
      if (!attentions.length) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(404).json({ error: 'No se encontró la atención clínica indicada.' });
      }
      if (Number(attentions[0].activo) !== 1) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(409).json({ error: 'La atención clínica indicada está inactiva.' });
      }
      if (Number(attentions[0].paciente_id) !== input.pacienteId) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(409).json({ error: 'La atención clínica no corresponde al paciente seleccionado.' });
      }
    } else {
      const [histories] = await connection.execute(
        `SELECT id FROM Historia_clinica WHERE paciente_id = ? LIMIT 1 FOR UPDATE`,
        [input.pacienteId]
      );
      let historyId;
      if (histories.length) {
        historyId = histories[0].id;
      } else {
        const historyNumber = `HC-${patients[0].dni}`;
        const [historyResult] = await connection.execute(
          `INSERT INTO Historia_clinica (paciente_id, numero_historia, creado_por, actualizado_por)
           VALUES (?, ?, ?, ?)`,
          [input.pacienteId, historyNumber, req.user.sub, req.user.sub]
        );
        historyId = historyResult.insertId;
      }

      const [attentionResult] = await connection.execute(
        `INSERT INTO Atencion_clinica
           (historia_clinica_id, paciente_id, odontologo_id, motivo_consulta, anamnesis, examen_bucal, creado_por, actualizado_por)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          historyId,
          input.pacienteId,
          odontologistId,
          'Evaluación para diagnóstico y plan de tratamiento',
          'Registrada desde diagnóstico y plan de tratamiento (PB05).',
          'Evaluación odontológica asociada al plan de tratamiento.',
          req.user.sub,
          req.user.sub
        ]
      );
      attentionId = attentionResult.insertId;
    }

    const [planResult] = await connection.execute(
      `INSERT INTO Plan_tratamiento
         (atencion_clinica_id, paciente_id, odontologo_id, diagnostico, plan_propuesto, estado, version, observaciones, creado_por, actualizado_por)
       VALUES (?, ?, ?, ?, ?, 'propuesto', 1, ?, ?, ?)`,
      [
        attentionId,
        input.pacienteId,
        odontologistId,
        input.diagnostico,
        input.planPropuesto,
        input.observaciones,
        req.user.sub,
        req.user.sub
      ]
    );

    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'CREATE', 'Plan_tratamiento', ?, ?)`,
      [
        req.user.sub,
        planResult.insertId,
        JSON.stringify({
          source: 'pb05-treatment-plan',
          paciente_id: input.pacienteId,
          atencion_clinica_id: attentionId,
          odontologo_id: odontologistId,
          estado: 'propuesto'
        })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({
      id: planResult.insertId,
      atencion_clinica_id: attentionId,
      estado: 'propuesto',
      version: 1,
      message: 'Diagnóstico y plan de tratamiento registrados.'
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
  listTreatmentPlanOptions,
  listTreatmentPlans,
  createTreatmentPlan,
  validateTreatmentPlanInput
};
