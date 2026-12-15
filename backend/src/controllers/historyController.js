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

async function listHistoryPatients(req, res, next) {
  try {
    const [patients] = await pool.execute(
      `SELECT id, dni, nombres, apellidos
       FROM Paciente
       WHERE activo = 1
       ORDER BY apellidos, nombres`
    );
    return res.json(patients);
  } catch (error) {
    return next(error);
  }
}

async function getPatientHistory(req, res, next) {
  const pacienteId = parseId(req.params.pacienteId);
  if (!pacienteId) {
    return res.status(400).json({ error: 'El identificador del paciente no es válido.' });
  }

  try {
    const [patients] = await pool.execute(
      `SELECT id, dni, nombres, apellidos, telefono, email, fecha_nacimiento
       FROM Paciente
       WHERE id = ? AND activo = 1
       LIMIT 1`,
      [pacienteId]
    );
    if (!patients.length) {
      return res.status(404).json({ error: 'No se encontró un paciente activo con ese identificador.' });
    }
    const patient = patients[0];

    const [appointments] = await pool.execute(
      `SELECT c.id, c.inicio, c.fin, c.estado, c.motivo,
              CONCAT(u.nombres, ' ', u.apellidos) AS odontologo,
              s.nombre AS consultorio
       FROM Cita c
       INNER JOIN Odontologo o ON o.id = c.odontologo_id
       INNER JOIN Usuario u ON u.id = o.usuario_id
       INNER JOIN Consultorio_sillon s ON s.id = c.consultorio_id
       WHERE c.paciente_id = ? AND c.activo = 1
       ORDER BY c.inicio DESC`,
      [pacienteId]
    );

    if (req.user.role === 'asistente') {
      return res.json({
        access_level: 'admision',
        clinical_access: false,
        notice: 'Vista restringida al rol asistente (admisión): solo datos de filiación y citas, sin contenido clínico.',
        patient,
        appointments,
        attentions: [],
        treatment_plans: [],
        consents: [],
        procedures: []
      });
    }

    if (req.user.role === 'admin') {
      const [summaryRows] = await pool.execute(
        `SELECT
           (SELECT COUNT(*) FROM Atencion_clinica WHERE paciente_id = ? AND activo = 1) AS total_atenciones,
           (SELECT COUNT(*) FROM Plan_tratamiento WHERE paciente_id = ? AND activo = 1) AS total_planes,
           (SELECT COUNT(*) FROM Plan_tratamiento WHERE paciente_id = ? AND activo = 1 AND es_actual = 1 AND estado = 'propuesto') AS planes_pendientes,
           (SELECT COUNT(*) FROM Procedimiento_clinico pc
            INNER JOIN Atencion_clinica a ON a.id = pc.atencion_clinica_id
            WHERE a.paciente_id = ? AND pc.activo = 1) AS total_procedimientos`,
        [pacienteId, pacienteId, pacienteId, pacienteId]
      );
      return res.json({
        access_level: 'admin',
        clinical_access: false,
        notice: 'Vista de control administrativo: filiación, citas y resumen operativo sin detalle clínico sensible.',
        patient,
        appointments,
        summary: summaryRows[0] || {
          total_atenciones: 0,
          total_planes: 0,
          planes_pendientes: 0,
          total_procedimientos: 0
        },
        attentions: [],
        treatment_plans: [],
        consents: [],
        procedures: []
      });
    }

    const [[histories], [attentions], [treatmentPlans], [consents], [procedures]] = await Promise.all([
      pool.execute(
        `SELECT id, numero_historia, antecedentes_generales, alergias, observaciones, creado_en
         FROM Historia_clinica
         WHERE paciente_id = ? AND activo = 1
         LIMIT 1`,
        [pacienteId]
      ),
      pool.execute(
        `SELECT a.id, a.fecha_atencion, a.motivo_consulta, a.anamnesis,
                a.antecedentes, a.examen_bucal, a.observaciones,
                CONCAT(u.nombres, ' ', u.apellidos) AS odontologo
         FROM Atencion_clinica a
         INNER JOIN Odontologo o ON o.id = a.odontologo_id
         INNER JOIN Usuario u ON u.id = o.usuario_id
         WHERE a.paciente_id = ? AND a.activo = 1
         ORDER BY a.fecha_atencion DESC, a.id DESC`,
        [pacienteId]
      ),
      pool.execute(
        `SELECT pt.id, pt.plan_padre_id, pt.atencion_clinica_id, pt.diagnostico,
                pt.plan_propuesto, pt.estado, pt.version, pt.es_actual,
                pt.observaciones, pt.creado_en,
                CONCAT(u.nombres, ' ', u.apellidos) AS odontologo
         FROM Plan_tratamiento pt
         INNER JOIN Odontologo o ON o.id = pt.odontologo_id
         INNER JOIN Usuario u ON u.id = o.usuario_id
         WHERE pt.paciente_id = ? AND pt.activo = 1
         ORDER BY pt.creado_en DESC, pt.version DESC, pt.id DESC`,
        [pacienteId]
      ),
      pool.execute(
        `SELECT ci.id, ci.plan_tratamiento_id, ci.estado, ci.fecha_decision,
                ci.observaciones, ci.creado_en, pt.version
         FROM Consentimiento_informado ci
         INNER JOIN Plan_tratamiento pt ON pt.id = ci.plan_tratamiento_id
         WHERE pt.paciente_id = ? AND ci.activo = 1 AND pt.activo = 1
         ORDER BY COALESCE(ci.fecha_decision, ci.creado_en) DESC, ci.id DESC`,
        [pacienteId]
      ),
      pool.execute(
        `SELECT pc.id, pc.atencion_clinica_id, pc.plan_tratamiento_id,
                pc.fecha_procedimiento, pc.procedimiento, pc.detalle, pc.observaciones,
                CONCAT(u.nombres, ' ', u.apellidos) AS odontologo
         FROM Procedimiento_clinico pc
         INNER JOIN Atencion_clinica a ON a.id = pc.atencion_clinica_id
         INNER JOIN Odontologo o ON o.id = pc.odontologo_id
         INNER JOIN Usuario u ON u.id = o.usuario_id
         WHERE a.paciente_id = ? AND pc.activo = 1
         ORDER BY pc.fecha_procedimiento DESC, pc.id DESC`,
        [pacienteId]
      )
    ]);

    return res.json({
      access_level: 'clinico',
      clinical_access: true,
      notice: 'Vista clínica completa para odontólogo.',
      patient,
      clinical_record: histories[0] || null,
      appointments,
      attentions,
      treatment_plans: treatmentPlans,
      consents,
      procedures
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listHistoryPatients,
  getPatientHistory
};
