const pool = require('../config/db');

async function listAppointments(req, res, next) {
  try {
    const odontologistFilter = req.user.role === 'odontologo'
      ? ' AND o.usuario_id = ?'
      : '';
    const params = req.user.role === 'odontologo' ? [req.user.sub] : [];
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
       WHERE c.activo = 1${odontologistFilter}
       ORDER BY c.inicio`,
      params
    );
    return res.json(appointments);
  } catch (error) {
    return next(error);
  }
}

async function createAppointment(req, res, next) {
  const { paciente_id, odontologo_id, consultorio_id, inicio, fin, motivo } = req.body;
  if (![paciente_id, odontologo_id, consultorio_id, inicio, fin].every(Boolean)) {
    return res.status(400).json({
      error: 'Paciente, odontólogo, consultorio, inicio y fin son obligatorios.'
    });
  }
  if (new Date(fin) <= new Date(inicio)) {
    return res.status(400).json({ error: 'La hora de fin debe ser posterior al inicio.' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [conflicts] = await connection.execute(
      `SELECT id FROM Cita
       WHERE activo = 1 AND estado NOT IN ('cancelada', 'no_asistio')
         AND inicio < ? AND fin > ?
         AND (odontologo_id = ? OR consultorio_id = ?)
       LIMIT 1 FOR UPDATE`,
      [fin, inicio, odontologo_id, consultorio_id]
    );
    if (conflicts.length) {
      await connection.rollback();
      return res.status(409).json({
        error: 'El odontólogo o el consultorio ya tiene una cita en ese horario.'
      });
    }

    const [result] = await connection.execute(
      `INSERT INTO Cita
         (paciente_id, odontologo_id, consultorio_id, creado_por, inicio, fin, motivo)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        paciente_id,
        odontologo_id,
        consultorio_id,
        req.user.sub,
        inicio,
        fin,
        motivo || null
      ]
    );
    await connection.commit();
    return res.status(201).json({ id: result.insertId, message: 'Cita creada.' });
  } catch (error) {
    if (connection) await connection.rollback();
    return next(error);
  } finally {
    if (connection) connection.release();
  }
}

module.exports = { listAppointments, createAppointment };
