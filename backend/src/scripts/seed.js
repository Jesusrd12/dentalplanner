const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const bcrypt = require('bcrypt');
const pool = require('../config/db');

async function ensureUser({ roleName, email, password, nombres, apellidos, telefono = null }) {
  const [roles] = await pool.execute(
    `SELECT id FROM Rol WHERE nombre = ? AND activo = 1 LIMIT 1`,
    [roleName]
  );
  if (!roles.length) {
    throw new Error(`No existe el rol activo '${roleName}'. Ejecuta database/schema.sql primero.`);
  }

  const [existing] = await pool.execute(
    `SELECT id FROM Usuario WHERE email = ? LIMIT 1`,
    [email]
  );
  if (existing.length) {
    return { id: existing[0].id, created: false };
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const [result] = await pool.execute(
    `INSERT INTO Usuario (rol_id, email, password_hash, nombres, apellidos, telefono)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [roles[0].id, email, passwordHash, nombres, apellidos, telefono]
  );
  return { id: result.insertId, created: true };
}

async function seed() {
  await pool.execute(
    `INSERT IGNORE INTO Rol (nombre, descripcion) VALUES
      ('admin', 'Administración del sistema'),
      ('odontologo', 'Consulta de agenda y atención clínica'),
      ('asistente', 'Gestión de admisión y pacientes'),
      ('paciente', 'Acceso del paciente')`
  );

  const admin = await ensureUser({
    roleName: 'admin',
    email: 'admin@dentaliss.com',
    password: 'Admin123',
    nombres: 'Admin',
    apellidos: 'Dentaliss',
    telefono: '951000001'
  });

  const asistente = await ensureUser({
    roleName: 'asistente',
    email: 'asistente@dentaliss.com',
    password: 'Asistente123',
    nombres: 'María',
    apellidos: 'Admisión',
    telefono: '951000002'
  });

  const odontoUser = await ensureUser({
    roleName: 'odontologo',
    email: 'odonto@dentaliss.com',
    password: 'Odonto123',
    nombres: 'Jhon',
    apellidos: 'Mamani',
    telefono: '951000003'
  });

  await pool.execute(
    `INSERT IGNORE INTO Odontologo (usuario_id, registro_profesional, especialidad)
     VALUES (?, 'COP-1001', 'Odontología General')`,
    [odontoUser.id]
  );

  await pool.execute(
    `INSERT IGNORE INTO Consultorio_sillon (codigo, nombre, descripcion) VALUES
      ('S-01', 'Consultorio 1 - Sillón A', 'Sillón principal de atención general'),
      ('S-02', 'Consultorio 2 - Sillón B', 'Sillón de rehabilitación y endodoncia')`
  );

  await pool.execute(
    `INSERT IGNORE INTO Paciente (dni, nombres, apellidos, telefono, email, fecha_nacimiento) VALUES
      ('71234567', 'Lucía', 'Quispe', '951111222', 'lucia.quispe@demo.test', '1996-05-10'),
      ('72345678', 'Carlos', 'Condori', '951333444', 'carlos.condori@demo.test', '1991-11-22')`
  );

  console.log('Seed de datos ficticios ejecutado correctamente:');
  console.log(`- admin@dentaliss.com / Admin123 (${admin.created ? 'creado' : 'ya existía'})`);
  console.log(`- asistente@dentaliss.com / Asistente123 (${asistente.created ? 'creado' : 'ya existía'})`);
  console.log(`- odonto@dentaliss.com / Odonto123 (${odontoUser.created ? 'creado' : 'ya existía'})`);
  console.log('- Sillones: S-01, S-02 | Pacientes ficticios: DNI 71234567, 72345678');

  await pool.end();
}

seed().catch((error) => {
  console.error('Error al ejecutar seed:', error.message);
  process.exit(1);
});
