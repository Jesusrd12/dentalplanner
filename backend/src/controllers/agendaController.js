const pool = require('../config/db');

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const WEEK_DAYS = 7;

function isCalendarDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1000) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function addDays(value, days) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  if (date.getUTCFullYear() > 9999) return null;
  return date.toISOString().slice(0, 10);
}

function getDayRange(date) {
  return {
    start: `${date} 00:00:00`,
    end: `${addDays(date, 1)} 00:00:00`
  };
}

function buildChairAvailability(chairs, appointments, blocks, start, end) {
  const occupiedByChair = new Map();
  for (const appointment of appointments) {
    if (['cancelada', 'no_asistio'].includes(appointment.estado)) continue;
    const intervals = occupiedByChair.get(String(appointment.consultorio_id)) || [];
    intervals.push({ start: appointment.inicio, end: appointment.fin });
    occupiedByChair.set(String(appointment.consultorio_id), intervals);
  }
  for (const block of blocks) {
    const intervals = occupiedByChair.get(String(block.consultorio_id)) || [];
    intervals.push({ start: block.inicio, end: block.fin });
    occupiedByChair.set(String(block.consultorio_id), intervals);
  }

  return chairs.map((chair) => {
    const busy = (occupiedByChair.get(String(chair.id)) || [])
      .map((interval) => ({
        start: interval.start > start ? interval.start : start,
        end: interval.end < end ? interval.end : end
      }))
      .filter((interval) => interval.start < interval.end)
      .sort((left, right) => left.start.localeCompare(right.start));

    const freeIntervals = [];
    let cursor = start;
    for (const interval of busy) {
      if (interval.start > cursor) {
        freeIntervals.push({
          inicio: cursor.replace(' ', 'T'),
          fin: interval.start.replace(' ', 'T')
        });
      }
      if (interval.end > cursor) cursor = interval.end;
      if (cursor >= end) break;
    }
    if (cursor < end) {
      freeIntervals.push({
        inicio: cursor.replace(' ', 'T'),
        fin: end.replace(' ', 'T')
      });
    }

    return {
      consultorio_id: chair.id,
      codigo: chair.codigo,
      nombre: chair.nombre,
      intervalos_libres: freeIntervals
    };
  });
}

async function getAppointments(req, start, end) {
  const odontologistFilter = req.user.role === 'odontologo'
    ? ' AND o.usuario_id = ?'
    : '';
  const params = [end, start];
  if (req.user.role === 'odontologo') params.push(req.user.sub);
  const [appointments] = await pool.execute(
    `SELECT c.id, c.paciente_id, c.odontologo_id, c.consultorio_id,
            c.inicio, c.fin, c.estado, c.motivo,
            CONCAT(p.nombres, ' ', p.apellidos) AS paciente,
            CONCAT(u.nombres, ' ', u.apellidos) AS odontologo,
            s.codigo AS consultorio_codigo, s.nombre AS consultorio
     FROM Cita c
     INNER JOIN Paciente p ON p.id = c.paciente_id
     INNER JOIN Odontologo o ON o.id = c.odontologo_id
     INNER JOIN Usuario u ON u.id = o.usuario_id
     INNER JOIN Consultorio_sillon s ON s.id = c.consultorio_id
     WHERE c.activo = 1 AND c.inicio < ? AND c.fin > ?${odontologistFilter}
     ORDER BY c.inicio, c.id`,
    params
  );
  return appointments;
}

async function getBlocks(start, end) {
  const [blocks] = await pool.execute(
    `SELECT b.id, b.consultorio_id, s.codigo AS consultorio_codigo,
            s.nombre AS consultorio, b.inicio, b.fin, b.motivo
     FROM Bloqueo_horario b
     INNER JOIN Consultorio_sillon s ON s.id = b.consultorio_id
     WHERE b.activo = 1 AND b.consultorio_id IS NOT NULL
       AND b.inicio < ? AND b.fin > ?
     ORDER BY b.inicio, b.id`,
    [end, start]
  );
  return blocks;
}

function summarizeAppointments(appointments) {
  const counts = {
    total: appointments.length,
    programadas: 0,
    confirmadas: 0,
    completadas: 0,
    canceladas: 0,
    no_asistio: 0
  };
  const metricByStatus = {
    programada: 'programadas',
    confirmada: 'confirmadas',
    completada: 'completadas',
    cancelada: 'canceladas',
    no_asistio: 'no_asistio'
  };
  for (const appointment of appointments) {
    const metric = metricByStatus[appointment.estado];
    if (metric) {
      counts[metric] += 1;
    }
  }
  return counts;
}

async function getDayAgenda(req, res, next) {
  const date = req.query.date;
  if (!isCalendarDate(date) || !addDays(date, 1)) {
    return res.status(400).json({
      error: 'La fecha es obligatoria y debe tener formato AAAA-MM-DD.'
    });
  }

  const { start, end } = getDayRange(date);
  try {
    const [appointments, blocks, chairsResult, occupancyResult] = await Promise.all([
      getAppointments(req, start, end),
      getBlocks(start, end),
      pool.execute(
        `SELECT id, codigo, nombre
         FROM Consultorio_sillon
         WHERE activo = 1
         ORDER BY nombre, id`
      ),
      pool.execute(
        `SELECT consultorio_id, inicio, fin, estado
         FROM Cita
         WHERE activo = 1 AND inicio < ? AND fin > ?`,
        [end, start]
      )
    ]);
    const chairs = chairsResult[0];
    const occupancy = occupancyResult[0];
    return res.json({
      fecha: date,
      citas: appointments,
      metricas: summarizeAppointments(appointments),
      bloqueos: blocks,
      disponibilidad_sillones: buildChairAvailability(chairs, occupancy, blocks, start, end)
    });
  } catch (error) {
    return next(error);
  }
}

async function getWeekAgenda(req, res, next) {
  const { start: startDate, end: endDate } = req.query;
  if (!isCalendarDate(startDate) || !isCalendarDate(endDate)
    || addDays(startDate, WEEK_DAYS - 1) !== endDate
    || !addDays(endDate, 1)) {
    return res.status(400).json({
      error: 'Se requiere un rango válido de siete días con formato AAAA-MM-DD.'
    });
  }

  const start = `${startDate} 00:00:00`;
  const end = `${addDays(endDate, 1)} 00:00:00`;
  try {
    const [appointments, blocks] = await Promise.all([
      getAppointments(req, start, end),
      getBlocks(start, end)
    ]);
    return res.json({
      inicio: startDate,
      fin: endDate,
      citas: appointments,
      bloqueos: blocks
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getDayAgenda,
  getWeekAgenda,
  isCalendarDate,
  buildChairAvailability,
  summarizeAppointments
};
