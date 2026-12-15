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

function validateOptionalText(value, fieldLabel, maxLength) {
  if (value === undefined || value === null || value === '') {
    return { value: null };
  }
  if (typeof value !== 'string') {
    return { error: `${fieldLabel} debe ser texto.` };
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    return { error: `${fieldLabel} no puede superar ${maxLength} caracteres.` };
  }
  return { value: trimmed || null };
}

function validateClinicalAttentionInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  const pacienteId = parseId(body.paciente_id);
  if (!pacienteId) {
    return { error: 'El paciente es obligatorio y debe ser válido.' };
  }

  const anamnesis = typeof body.anamnesis === 'string' ? body.anamnesis.trim() : '';
  if (!anamnesis || anamnesis.length > 5000) {
    return { error: 'La anamnesis es obligatoria y no puede superar 5000 caracteres.' };
  }

  const examenBucal = typeof body.examen_bucal === 'string' ? body.examen_bucal.trim() : '';
  if (!examenBucal || examenBucal.length > 5000) {
    return { error: 'El examen bucal es obligatorio y no puede superar 5000 caracteres.' };
  }

  const motivoCheck = validateOptionalText(body.motivo_consulta, 'El motivo de consulta', 255);
  if (motivoCheck.error) return motivoCheck;
  const antecedentesCheck = validateOptionalText(body.antecedentes, 'Los antecedentes', 5000);
  if (antecedentesCheck.error) return antecedentesCheck;
  const alergiasCheck = validateOptionalText(body.alergias, 'Las alergias', 5000);
  if (alergiasCheck.error) return alergiasCheck;
  const obsCheck = validateOptionalText(body.observaciones, 'Las observaciones', 5000);
  if (obsCheck.error) return obsCheck;

  return {
    value: {
      pacienteId,
      motivoConsulta: motivoCheck.value,
      anamnesis,
      antecedentes: antecedentesCheck.value,
      alergias: alergiasCheck.value,
      examenBucal,
      observaciones: obsCheck.value
    }
  };
}

async function listClinicalAttentionOptions(req, res, next) {
  try {
    const [patients] = await pool.execute(
      `SELECT p.id, p.dni, p.nombres, p.apellidos,
              hc.numero_historia, hc.antecedentes_generales, hc.alergias
       FROM Paciente p
       LEFT JOIN Historia_clinica hc ON hc.paciente_id = p.id AND hc.activo = 1
       WHERE p.activo = 1
       ORDER BY p.apellidos, p.nombres`
    );
    return res.json({ patients });
  } catch (error) {
    return next(error);
  }
}

async function listClinicalAttentions(req, res, next) {
  try {
    const params = [req.user.sub];
    let patientFilter = '';

    if (req.query && req.query.paciente_id !== undefined && req.query.paciente_id !== '') {
      const pacienteId = parseId(req.query.paciente_id);
      if (!pacienteId) {
        return res.status(400).json({ error: 'El filtro de paciente no es válido.' });
      }
      patientFilter = ' AND a.paciente_id = ?';
      params.push(pacienteId);
    }

    const [attentions] = await pool.execute(
      `SELECT a.id, a.historia_clinica_id, a.paciente_id, a.fecha_atencion,
              a.motivo_consulta, a.anamnesis, a.antecedentes, a.examen_bucal,
              a.observaciones, hc.numero_historia, hc.alergias,
              p.dni AS paciente_dni,
              CONCAT(p.nombres, ' ', p.apellidos) AS paciente
       FROM Atencion_clinica a
       INNER JOIN Historia_clinica hc ON hc.id = a.historia_clinica_id
       INNER JOIN Paciente p ON p.id = a.paciente_id
       INNER JOIN Odontologo o ON o.id = a.odontologo_id
       WHERE a.activo = 1 AND o.activo = 1 AND o.usuario_id = ?${patientFilter}
       ORDER BY a.fecha_atencion DESC, a.id DESC`,
      params
    );
    return res.json(attentions);
  } catch (error) {
    return next(error);
  }
}

async function createClinicalAttention(req, res, next) {
  const validation = validateClinicalAttentionInput(req.body);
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

    const [histories] = await connection.execute(
      `SELECT id FROM Historia_clinica WHERE paciente_id = ? LIMIT 1 FOR UPDATE`,
      [input.pacienteId]
    );
    let historyId;
    if (histories.length) {
      historyId = histories[0].id;
      if (input.alergias !== null || input.antecedentes !== null) {
        await connection.execute(
          `UPDATE Historia_clinica
           SET alergias = COALESCE(?, alergias),
               antecedentes_generales = COALESCE(?, antecedentes_generales),
               actualizado_por = ?
           WHERE id = ?`,
          [input.alergias, input.antecedentes, req.user.sub, historyId]
        );
      }
    } else {
      const [historyResult] = await connection.execute(
        `INSERT INTO Historia_clinica
           (paciente_id, numero_historia, antecedentes_generales, alergias, creado_por, actualizado_por)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          input.pacienteId,
          `HC-${patients[0].dni}`,
          input.antecedentes,
          input.alergias,
          req.user.sub,
          req.user.sub
        ]
      );
      historyId = historyResult.insertId;
    }

    const [attentionResult] = await connection.execute(
      `INSERT INTO Atencion_clinica
         (historia_clinica_id, paciente_id, odontologo_id, motivo_consulta, anamnesis, antecedentes, examen_bucal, observaciones, creado_por, actualizado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        historyId,
        input.pacienteId,
        odontologistId,
        input.motivoConsulta,
        input.anamnesis,
        input.antecedentes,
        input.examenBucal,
        input.observaciones,
        req.user.sub,
        req.user.sub
      ]
    );

    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'CREATE', 'Atencion_clinica', ?, ?)`,
      [
        req.user.sub,
        attentionResult.insertId,
        JSON.stringify({
          source: 'pb04-anamnesis-oral-exam',
          historia_clinica_id: historyId,
          paciente_id: input.pacienteId,
          odontologo_id: odontologistId
        })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({
      id: attentionResult.insertId,
      historia_clinica_id: historyId,
      message: 'Anamnesis y examen bucal registrados correctamente.'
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
  listClinicalAttentionOptions,
  listClinicalAttentions,
  createClinicalAttention,
  validateClinicalAttentionInput
};
