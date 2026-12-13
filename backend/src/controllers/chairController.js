const pool = require('../config/db');

function validateChairInput(body, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'El cuerpo de la solicitud debe ser un objeto.' };
  }

  const value = {};
  if (!partial || Object.prototype.hasOwnProperty.call(body, 'codigo')) {
    const codigo = typeof body.codigo === 'string' ? body.codigo.trim() : '';
    if (!codigo || codigo.length > 40) {
      return { error: 'El código es obligatorio y no puede superar 40 caracteres.' };
    }
    value.codigo = codigo;
  }
  if (!partial || Object.prototype.hasOwnProperty.call(body, 'nombre')) {
    const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
    if (!nombre || nombre.length > 100) {
      return { error: 'El nombre es obligatorio y no puede superar 100 caracteres.' };
    }
    value.nombre = nombre;
  }
  if (!partial || Object.prototype.hasOwnProperty.call(body, 'descripcion')) {
    const descripcion = body.descripcion == null || body.descripcion === ''
      ? null
      : body.descripcion;
    if (typeof descripcion !== 'string' && descripcion !== null) {
      return { error: 'La descripción debe ser texto.' };
    }
    if (descripcion && descripcion.trim().length > 255) {
      return { error: 'La descripción no puede superar 255 caracteres.' };
    }
    value.descripcion = descripcion && descripcion.trim() ? descripcion.trim() : null;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'activo')) {
    if (typeof body.activo !== 'boolean') {
      return { error: 'El estado activo debe ser verdadero o falso.' };
    }
    value.activo = body.activo ? 1 : 0;
  }
  if (partial && Object.keys(value).length === 0) {
    return { error: 'Indique al menos un campo para actualizar.' };
  }

  return { value };
}

async function listChairs(req, res, next) {
  try {
    const activeFilter = req.user.role === 'admin' ? '' : 'WHERE activo = 1';
    const [chairs] = await pool.execute(
      `SELECT id, codigo, nombre, descripcion, activo
       FROM Consultorio_sillon ${activeFilter}
       ORDER BY codigo`
    );
    return res.json(chairs);
  } catch (error) {
    return next(error);
  }
}

async function createChair(req, res, next) {
  const validation = validateChairInput(req.body);
  if (validation.error) {
    return res.status(400).json({ error: validation.error });
  }

  let connection;
  let transactionStarted = false;
  try {
    const chair = validation.value;
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [result] = await connection.execute(
      `INSERT INTO Consultorio_sillon (codigo, nombre, descripcion)
       VALUES (?, ?, ?)`,
      [chair.codigo, chair.nombre, chair.descripcion]
    );
    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'CREATE', 'Consultorio_sillon', ?, ?)`,
      [
        req.user.sub,
        result.insertId,
        JSON.stringify({ source: 'chair-management', codigo: chair.codigo })
      ]
    );

    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({ id: result.insertId, message: 'Sillón registrado.' });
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
      return res.status(409).json({ error: 'Ya existe un sillón con ese código.' });
    }
    return next(error);
  } finally {
    if (connection) connection.release();
  }
}

async function updateChair(req, res, next) {
  const chairId = Number(req.params.id);
  if (!Number.isSafeInteger(chairId) || chairId <= 0) {
    return res.status(400).json({ error: 'El identificador del sillón no es válido.' });
  }

  const validation = validateChairInput(req.body, { partial: true });
  if (validation.error) {
    return res.status(400).json({ error: validation.error });
  }

  const columns = {
    codigo: 'codigo',
    nombre: 'nombre',
    descripcion: 'descripcion',
    activo: 'activo'
  };
  const entries = Object.entries(validation.value);
  const assignments = entries.map(([field]) => `${columns[field]} = ?`).join(', ');
  const values = entries.map(([, value]) => value);

  let connection;
  let transactionStarted = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [chairs] = await connection.execute(
      `SELECT id FROM Consultorio_sillon WHERE id = ? FOR UPDATE`,
      [chairId]
    );
    if (!chairs.length) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'No se encontró el sillón.' });
    }

    await connection.execute(
      `UPDATE Consultorio_sillon SET ${assignments} WHERE id = ?`,
      [...values, chairId]
    );
    await connection.execute(
      `INSERT INTO Auditoria_Log (usuario_id, accion, entidad, entidad_id, detalles)
       VALUES (?, 'UPDATE', 'Consultorio_sillon', ?, ?)`,
      [req.user.sub, chairId, JSON.stringify({ changes: validation.value })]
    );

    await connection.commit();
    transactionStarted = false;
    return res.json({ id: chairId, message: 'Sillón actualizado.' });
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
      return res.status(409).json({ error: 'Ya existe un sillón con ese código.' });
    }
    return next(error);
  } finally {
    if (connection) connection.release();
  }
}

module.exports = { listChairs, createChair, updateChair, validateChairInput };
