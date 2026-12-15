const pool = require('../config/db');

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) {
    return false;
  }
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

function buildDateFilter(column, desde, hasta) {
  const clauses = [];
  const params = [];
  if (desde) {
    clauses.push(` AND ${column} >= ?`);
    params.push(`${desde} 00:00:00`);
  }
  if (hasta) {
    clauses.push(` AND ${column} <= ?`);
    params.push(`${hasta} 23:59:59`);
  }
  return { sql: clauses.join(''), params };
}

async function getControlReports(req, res, next) {
  try {
    const desde = req.query && req.query.desde ? String(req.query.desde).trim() : '';
    const hasta = req.query && req.query.hasta ? String(req.query.hasta).trim() : '';

    if (desde && !isValidIsoDate(desde)) {
      return res.status(400).json({ error: 'La fecha inicial debe tener formato AAAA-MM-DD.' });
    }
    if (hasta && !isValidIsoDate(hasta)) {
      return res.status(400).json({ error: 'La fecha final debe tener formato AAAA-MM-DD.' });
    }
    if (desde && hasta && desde > hasta) {
      return res.status(400).json({ error: 'La fecha inicial no puede ser posterior a la fecha final.' });
    }

    const attFilter = buildDateFilter('fecha_atencion', desde, hasta);
    const planFilter = buildDateFilter('creado_en', desde, hasta);
    const procFilter = buildDateFilter('fecha_procedimiento', desde, hasta);
    const citaFilter = buildDateFilter('inicio', desde, hasta);

    const [[attentionsByPeriod], [plansByState], [topTreatments], [appointmentsByState]] = await Promise.all([
      pool.execute(
        `SELECT DATE(fecha_atencion) AS periodo, COUNT(*) AS total
         FROM Atencion_clinica
         WHERE activo = 1${attFilter.sql}
         GROUP BY DATE(fecha_atencion)
         ORDER BY periodo DESC`,
        attFilter.params
      ),
      pool.execute(
        `SELECT estado, COUNT(*) AS total
         FROM Plan_tratamiento
         WHERE activo = 1 AND es_actual = 1${planFilter.sql}
         GROUP BY estado
         ORDER BY estado`,
        planFilter.params
      ),
      pool.execute(
        `SELECT procedimiento, COUNT(*) AS total
         FROM Procedimiento_clinico
         WHERE activo = 1${procFilter.sql}
         GROUP BY procedimiento
         ORDER BY total DESC, procedimiento ASC
         LIMIT 10`,
        procFilter.params
      ),
      pool.execute(
        `SELECT estado, COUNT(*) AS total
         FROM Cita
         WHERE activo = 1${citaFilter.sql}
         GROUP BY estado
         ORDER BY estado`,
        citaFilter.params
      )
    ]);

    return res.json({
      periodo: { desde: desde || null, hasta: hasta || null },
      atenciones_por_periodo: attentionsByPeriod,
      planes_por_estado: plansByState,
      tratamientos_mas_frecuentes: topTreatments,
      citas_por_estado: appointmentsByState
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getControlReports,
  isValidIsoDate
};
