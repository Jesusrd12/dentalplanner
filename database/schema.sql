CREATE DATABASE IF NOT EXISTS dentalplanner
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE dentalplanner;

CREATE TABLE IF NOT EXISTS Rol (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre VARCHAR(50) NOT NULL,
  descripcion VARCHAR(255) NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_rol_nombre (nombre)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Usuario (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  rol_id INT UNSIGNED NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  nombres VARCHAR(100) NOT NULL,
  apellidos VARCHAR(100) NOT NULL,
  telefono VARCHAR(30) NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuario_email (email),
  CONSTRAINT fk_usuario_rol FOREIGN KEY (rol_id) REFERENCES Rol (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Paciente (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  dni VARCHAR(30) NOT NULL,
  nombres VARCHAR(100) NOT NULL,
  apellidos VARCHAR(100) NOT NULL,
  telefono VARCHAR(30) NULL,
  email VARCHAR(190) NULL,
  fecha_nacimiento DATE NULL,
  notas TEXT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_paciente_dni (dni),
  UNIQUE KEY uq_paciente_email (email),
  KEY idx_paciente_nombre (apellidos, nombres)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Odontologo (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id BIGINT UNSIGNED NOT NULL,
  registro_profesional VARCHAR(80) NULL,
  especialidad VARCHAR(120) NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_odontologo_usuario (usuario_id),
  UNIQUE KEY uq_odontologo_registro_profesional (registro_profesional),
  CONSTRAINT fk_odontologo_usuario FOREIGN KEY (usuario_id) REFERENCES Usuario (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Consultorio_sillon (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  codigo VARCHAR(40) NOT NULL,
  nombre VARCHAR(100) NOT NULL,
  descripcion VARCHAR(255) NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_consultorio_codigo (codigo)
) ENGINE=InnoDB;

SET @odontologist_cop_unique_exists = (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'Odontologo'
    AND index_name = 'uq_odontologo_registro_profesional'
);
SET @odontologist_cop_unique_sql = IF(
  @odontologist_cop_unique_exists = 0,
  'ALTER TABLE Odontologo ADD UNIQUE KEY uq_odontologo_registro_profesional (registro_profesional)',
  'SELECT 1'
);
PREPARE odontologist_cop_unique_stmt FROM @odontologist_cop_unique_sql;
EXECUTE odontologist_cop_unique_stmt;
DEALLOCATE PREPARE odontologist_cop_unique_stmt;

CREATE TABLE IF NOT EXISTS Plantilla_recordatoria (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre VARCHAR(100) NOT NULL,
  canal ENUM('email', 'sms', 'whatsapp') NOT NULL,
  contenido TEXT NOT NULL,
  minutos_antes INT UNSIGNED NOT NULL DEFAULT 1440,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_plantilla_activo_canal (activo, canal)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Cita (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  paciente_id BIGINT UNSIGNED NOT NULL,
  odontologo_id BIGINT UNSIGNED NOT NULL,
  consultorio_id BIGINT UNSIGNED NOT NULL,
  creado_por BIGINT UNSIGNED NULL,
  inicio DATETIME NOT NULL,
  fin DATETIME NOT NULL,
  estado ENUM('programada', 'confirmada', 'completada', 'cancelada', 'no_asistio')
    NOT NULL DEFAULT 'programada',
  motivo VARCHAR(255) NULL,
  notas TEXT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_cita_inicio (inicio),
  KEY idx_cita_paciente_inicio (paciente_id, inicio),
  KEY idx_cita_odontologo_horario (odontologo_id, inicio, fin),
  KEY idx_cita_consultorio_horario (consultorio_id, inicio, fin),
  CONSTRAINT fk_cita_paciente FOREIGN KEY (paciente_id) REFERENCES Paciente (id),
  CONSTRAINT fk_cita_odontologo FOREIGN KEY (odontologo_id) REFERENCES Odontologo (id),
  CONSTRAINT fk_cita_consultorio FOREIGN KEY (consultorio_id) REFERENCES Consultorio_sillon (id),
  CONSTRAINT fk_cita_creado_por FOREIGN KEY (creado_por) REFERENCES Usuario (id),
  CONSTRAINT chk_cita_intervalo CHECK (fin > inicio)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Bloqueo_horario (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  odontologo_id BIGINT UNSIGNED NULL,
  consultorio_id BIGINT UNSIGNED NULL,
  creado_por BIGINT UNSIGNED NULL,
  inicio DATETIME NOT NULL,
  fin DATETIME NOT NULL,
  motivo VARCHAR(255) NOT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_bloqueo_odontologo_horario (odontologo_id, inicio, fin),
  KEY idx_bloqueo_consultorio_horario (consultorio_id, inicio, fin),
  CONSTRAINT fk_bloqueo_odontologo FOREIGN KEY (odontologo_id) REFERENCES Odontologo (id),
  CONSTRAINT fk_bloqueo_consultorio FOREIGN KEY (consultorio_id) REFERENCES Consultorio_sillon (id),
  CONSTRAINT fk_bloqueo_creado_por FOREIGN KEY (creado_por) REFERENCES Usuario (id),
  CONSTRAINT chk_bloqueo_intervalo CHECK (fin > inicio)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Auditoria_Log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id BIGINT UNSIGNED NULL,
  accion VARCHAR(80) NOT NULL,
  entidad VARCHAR(80) NOT NULL,
  entidad_id BIGINT UNSIGNED NULL,
  detalles JSON NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_auditoria_entidad (entidad, entidad_id),
  KEY idx_auditoria_creado_en (creado_en),
  CONSTRAINT fk_auditoria_usuario FOREIGN KEY (usuario_id) REFERENCES Usuario (id)
) ENGINE=InnoDB;

INSERT IGNORE INTO Rol (nombre, descripcion) VALUES
  ('admin', 'Administración del sistema'),
  ('odontologo', 'Consulta de agenda y atención clínica'),
  ('asistente', 'Gestión de admisión y pacientes'),
  ('paciente', 'Acceso del paciente');

UPDATE Usuario AS u
JOIN Rol AS old_role ON old_role.id = u.rol_id AND old_role.nombre = 'recepcionista'
JOIN Rol AS assistant_role ON assistant_role.nombre = 'asistente'
SET u.rol_id = assistant_role.id;

DELETE FROM Rol WHERE nombre = 'recepcionista';

SET @patient_email_unique_exists = (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'Paciente'
    AND index_name = 'uq_paciente_email'
);
SET @patient_email_unique_sql = IF(
  @patient_email_unique_exists = 0,
  'ALTER TABLE Paciente ADD UNIQUE KEY uq_paciente_email (email)',
  'SELECT 1'
);
PREPARE patient_email_unique_stmt FROM @patient_email_unique_sql;
EXECUTE patient_email_unique_stmt;
DEALLOCATE PREPARE patient_email_unique_stmt;
