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

function normalizeDateTime(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;

  const [, yearText, monthText, dayText, hourText, minuteText, secondText = '00'] = match;
  const [year, month, day, hour, minute, second] = [
    yearText,
    monthText,
    dayText,
    hourText,
    minuteText,
    secondText
  ].map(Number);
  if (year < 1000 || year > 9999 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day) {
    return null;
  }

  return `${yearText}-${monthText}-${dayText} ${hourText}:${minuteText}:${secondText}`;
}

function validateBlockInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  const consultorioId = parseId(body.consultorio_id);
  if (!consultorioId) {
    return { error: 'El consultorio/sillón es obligatorio y debe ser válido.' };
  }

  const inicio = normalizeDateTime(body.inicio);
  const fin = normalizeDateTime(body.fin);
  if (!inicio || !fin) {
    return { error: 'El inicio y el fin deben ser fechas válidas en formato AAAA-MM-DDTHH:mm.' };
  }
  if (fin <= inicio) {
    return { error: 'La hora de fin debe ser posterior al inicio.' };
  }

  const motivo = typeof body.motivo === 'string' ? body.motivo.trim() : '';
  if (!motivo || motivo.length > 255) {
    return { error: 'El motivo es obligatorio y no puede superar 255 caracteres.' };
  }

  return { value: { consultorioId, inicio, fin, motivo } };
}

async function listBlocks(req, res, next) {
  try {
    const activeFilter = req.user.role === 'odontologo' ? ' AND b.activo = 1' : '';
    const [blocks] = await pool.execute(
      `SELECT b.id, b.consultorio_id, s.codigo AS consultorio_codigo,
              s.nombre AS consultorio, b.inicio, b.fin, b.motivo, b.activo, b.creado_en
       FROM Bloqueo_horario b
       INNER JOIN Consultorio_sillon s ON s.id = b.consultorio_id
       WHERE b.consultorio_id IS NOT NULL${activeFilter}
       ORDER BY b.inicio DESC`
    );
    return res.json(blocks);
  } catch (error) {
    return next(error);
  }
}

async function createBlock(req, res, next) {
  const validation = validateBlockInput(req.body);
  if (validation.error) {
    return res.status(400).json({ error: validation.error });
  }

  let connection;
  let transactionStarted = false;
  try {
    const block = validation.value;
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [chairs] = await connection.execute(
      `SELECT id, activo FROM Consultorio_sillon WHERE id = ? FOR UPDATE`,
      [block.consultorioId]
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

    const [blockConflicts] = await connection.execute(
      `SELECT id FROM Bloqueo_horario
       WHERE consultorio_id = ? AND activo = 1 AND inicio < ? AND fin > ?
       LIMIT 1 FOR UPDATE`,
      [block.consultorioId, block.fin, block.inicio]
    );
    if (blockConflicts.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({ error: 'Ya existe un bloqueo en ese horario para el sillón.' });
    }

    const [appointmentConflicts] = await connection.execute(
      `SELECT id FROM Cita
       WHERE consultorio_id = ? AND activo = 1
         AND estado NOT IN ('cancelada', 'no_asistio')
         AND inicio < ? AND fin > ?
       LIMIT 1 FOR UPDATE`,
      [block.consultorioId, block.fin, block.inicio]
    );
    if (appointmentConflicts.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(409).json({ error: 'El sillón ya tiene una cita en ese horario.' });
    }

    const [result] = await connection.execute(
      `INSERT INTO Bloqueo_horario (consultorio_id, creado_por, inicio, fin, motivo)
       VALUES (?, ?, ?, ?, ?)`,
      [block.consultorioId, req.user.sub, block.inicio, block.fin, block.motivo]
    );
    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'CREATE', 'Bloqueo_horario', ?, ?)`,
      [
        req.user.sub,
        result.insertId,
        JSON.stringify({
          source: 'chair-maintenance-block',
          consultorio_id: block.consultorioId,
          inicio: block.inicio,
          fin: block.fin
        })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({ id: result.insertId, message: 'Bloqueo de mantenimiento creado.' });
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

async function deactivateBlock(req, res, next) {
  const blockId = parseId(req.params.id);
  if (!blockId) {
    return res.status(400).json({ error: 'El identificador del bloqueo no es válido.' });
  }

  let connection;
  let transactionStarted = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [blocks] = await connection.execute(
      `SELECT id, consultorio_id, activo FROM Bloqueo_horario WHERE id = ? FOR UPDATE`,
      [blockId]
    );
    if (!blocks.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'No se encontró el bloqueo.' });
    }
    if (Number(blocks[0].activo) !== 1) {
      await connection.rollback();
      transactionStarted = false;
      return res.json({ id: blockId, message: 'El bloqueo ya estaba desactivado.' });
    }

    await connection.execute(
      `UPDATE Bloqueo_horario SET activo = 0 WHERE id = ?`,
      [blockId]
    );
    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'DEACTIVATE', 'Bloqueo_horario', ?, ?)`,
      [
        req.user.sub,
        blockId,
        JSON.stringify({
          source: 'chair-maintenance-block',
          consultorio_id: blocks[0].consultorio_id
        })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.json({ id: blockId, message: 'Bloqueo desactivado.' });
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
  listBlocks,
  createBlock,
  deactivateBlock,
  normalizeDateTime,
  validateBlockInput
};
