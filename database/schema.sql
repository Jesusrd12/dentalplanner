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

-- ============================================================================
-- Módulo clínico - Sprint 3 (PB05, PB06, PB08, PB17)
-- ============================================================================

CREATE TABLE IF NOT EXISTS Historia_clinica (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  paciente_id BIGINT UNSIGNED NOT NULL,
  numero_historia VARCHAR(40) NULL,
  antecedentes_generales TEXT NULL,
  alergias TEXT NULL,
  observaciones TEXT NULL,
  creado_por BIGINT UNSIGNED NULL,
  actualizado_por BIGINT UNSIGNED NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_historia_clinica_paciente (paciente_id),
  UNIQUE KEY uq_historia_clinica_numero (numero_historia),
  CONSTRAINT fk_historia_clinica_paciente FOREIGN KEY (paciente_id) REFERENCES Paciente (id),
  CONSTRAINT fk_historia_clinica_creado_por FOREIGN KEY (creado_por) REFERENCES Usuario (id),
  CONSTRAINT fk_historia_clinica_actualizado_por FOREIGN KEY (actualizado_por) REFERENCES Usuario (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Atencion_clinica (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  historia_clinica_id BIGINT UNSIGNED NOT NULL,
  paciente_id BIGINT UNSIGNED NOT NULL,
  odontologo_id BIGINT UNSIGNED NOT NULL,
  cita_id BIGINT UNSIGNED NULL,
  fecha_atencion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  motivo_consulta VARCHAR(255) NULL,
  anamnesis TEXT NOT NULL,
  antecedentes TEXT NULL,
  examen_bucal TEXT NOT NULL,
  observaciones TEXT NULL,
  creado_por BIGINT UNSIGNED NULL,
  actualizado_por BIGINT UNSIGNED NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_atencion_historia_fecha (historia_clinica_id, fecha_atencion),
  KEY idx_atencion_paciente_fecha (paciente_id, fecha_atencion),
  KEY idx_atencion_odontologo_fecha (odontologo_id, fecha_atencion),
  CONSTRAINT fk_atencion_historia FOREIGN KEY (historia_clinica_id) REFERENCES Historia_clinica (id),
  CONSTRAINT fk_atencion_paciente FOREIGN KEY (paciente_id) REFERENCES Paciente (id),
  CONSTRAINT fk_atencion_odontologo FOREIGN KEY (odontologo_id) REFERENCES Odontologo (id),
  CONSTRAINT fk_atencion_cita FOREIGN KEY (cita_id) REFERENCES Cita (id),
  CONSTRAINT fk_atencion_creado_por FOREIGN KEY (creado_por) REFERENCES Usuario (id),
  CONSTRAINT fk_atencion_actualizado_por FOREIGN KEY (actualizado_por) REFERENCES Usuario (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Plan_tratamiento (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  atencion_clinica_id BIGINT UNSIGNED NOT NULL,
  paciente_id BIGINT UNSIGNED NOT NULL,
  odontologo_id BIGINT UNSIGNED NOT NULL,
  diagnostico TEXT NOT NULL,
  plan_propuesto TEXT NOT NULL,
  estado ENUM('propuesto', 'aceptado', 'rechazado', 'en_curso', 'finalizado')
    NOT NULL DEFAULT 'propuesto',
  version INT UNSIGNED NOT NULL DEFAULT 1,
  plan_padre_id BIGINT UNSIGNED NULL,
  es_actual TINYINT(1) NOT NULL DEFAULT 1,
  observaciones TEXT NULL,
  creado_por BIGINT UNSIGNED NULL,
  actualizado_por BIGINT UNSIGNED NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_plan_atencion (atencion_clinica_id),
  KEY idx_plan_paciente_estado (paciente_id, estado),
  KEY idx_plan_odontologo (odontologo_id),
  KEY idx_plan_padre_version (plan_padre_id, version),
  CONSTRAINT fk_plan_atencion FOREIGN KEY (atencion_clinica_id) REFERENCES Atencion_clinica (id),
  CONSTRAINT fk_plan_paciente FOREIGN KEY (paciente_id) REFERENCES Paciente (id),
  CONSTRAINT fk_plan_odontologo FOREIGN KEY (odontologo_id) REFERENCES Odontologo (id),
  CONSTRAINT fk_plan_padre FOREIGN KEY (plan_padre_id) REFERENCES Plan_tratamiento (id),
  CONSTRAINT fk_plan_creado_por FOREIGN KEY (creado_por) REFERENCES Usuario (id),
  CONSTRAINT fk_plan_actualizado_por FOREIGN KEY (actualizado_por) REFERENCES Usuario (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Consentimiento_informado (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_tratamiento_id BIGINT UNSIGNED NOT NULL,
  estado ENUM('propuesto', 'aceptado', 'rechazado')
    NOT NULL DEFAULT 'propuesto',
  fecha_decision DATETIME NULL,
  observaciones TEXT NULL,
  creado_por BIGINT UNSIGNED NULL,
  actualizado_por BIGINT UNSIGNED NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_consentimiento_plan (plan_tratamiento_id),
  KEY idx_consentimiento_estado (estado, fecha_decision),
  CONSTRAINT fk_consentimiento_plan FOREIGN KEY (plan_tratamiento_id) REFERENCES Plan_tratamiento (id),
  CONSTRAINT fk_consentimiento_creado_por FOREIGN KEY (creado_por) REFERENCES Usuario (id),
  CONSTRAINT fk_consentimiento_actualizado_por FOREIGN KEY (actualizado_por) REFERENCES Usuario (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS Procedimiento_clinico (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  atencion_clinica_id BIGINT UNSIGNED NOT NULL,
  plan_tratamiento_id BIGINT UNSIGNED NULL,
  odontologo_id BIGINT UNSIGNED NOT NULL,
  fecha_procedimiento DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  procedimiento VARCHAR(255) NOT NULL,
  detalle TEXT NULL,
  observaciones TEXT NULL,
  creado_por BIGINT UNSIGNED NULL,
  actualizado_por BIGINT UNSIGNED NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_procedimiento_atencion (atencion_clinica_id, fecha_procedimiento),
  KEY idx_procedimiento_plan (plan_tratamiento_id),
  KEY idx_procedimiento_odontologo (odontologo_id),
  CONSTRAINT fk_procedimiento_atencion FOREIGN KEY (atencion_clinica_id) REFERENCES Atencion_clinica (id),
  CONSTRAINT fk_procedimiento_plan FOREIGN KEY (plan_tratamiento_id) REFERENCES Plan_tratamiento (id),
  CONSTRAINT fk_procedimiento_odontologo FOREIGN KEY (odontologo_id) REFERENCES Odontologo (id),
  CONSTRAINT fk_procedimiento_creado_por FOREIGN KEY (creado_por) REFERENCES Usuario (id),
  CONSTRAINT fk_procedimiento_actualizado_por FOREIGN KEY (actualizado_por) REFERENCES Usuario (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- Versionado de planes de tratamiento - Sprint 4 (PB10)
-- ============================================================================

SET @plan_padre_col_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'Plan_tratamiento'
    AND column_name = 'plan_padre_id'
);
SET @plan_padre_col_sql = IF(
  @plan_padre_col_exists = 0,
  'ALTER TABLE Plan_tratamiento ADD COLUMN plan_padre_id BIGINT UNSIGNED NULL AFTER version, ADD KEY idx_plan_padre_version (plan_padre_id, version), ADD CONSTRAINT fk_plan_padre FOREIGN KEY (plan_padre_id) REFERENCES Plan_tratamiento (id)',
  'SELECT 1'
);
PREPARE plan_padre_col_stmt FROM @plan_padre_col_sql;
EXECUTE plan_padre_col_stmt;
DEALLOCATE PREPARE plan_padre_col_stmt;

SET @plan_actual_col_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'Plan_tratamiento'
    AND column_name = 'es_actual'
);
SET @plan_actual_col_sql = IF(
  @plan_actual_col_exists = 0,
  'ALTER TABLE Plan_tratamiento ADD COLUMN es_actual TINYINT(1) NOT NULL DEFAULT 1 AFTER plan_padre_id',
  'SELECT 1'
);
PREPARE plan_actual_col_stmt FROM @plan_actual_col_sql;
EXECUTE plan_actual_col_stmt;
DEALLOCATE PREPARE plan_actual_col_stmt;

-- ============================================================================
-- Registro de alta clínica - Sprint 5 (PB12)
-- ============================================================================

CREATE TABLE IF NOT EXISTS Alta_clinica (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  paciente_id BIGINT UNSIGNED NOT NULL,
  odontologo_id BIGINT UNSIGNED NOT NULL,
  plan_tratamiento_id BIGINT UNSIGNED NULL,
  fecha_alta DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  motivo_alta VARCHAR(255) NOT NULL,
  observaciones TEXT NULL,
  creado_por BIGINT UNSIGNED NULL,
  actualizado_por BIGINT UNSIGNED NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_alta_paciente_fecha (paciente_id, fecha_alta),
  KEY idx_alta_odontologo (odontologo_id),
  CONSTRAINT fk_alta_paciente FOREIGN KEY (paciente_id) REFERENCES Paciente (id),
  CONSTRAINT fk_alta_odontologo FOREIGN KEY (odontologo_id) REFERENCES Odontologo (id),
  CONSTRAINT fk_alta_plan FOREIGN KEY (plan_tratamiento_id) REFERENCES Plan_tratamiento (id),
  CONSTRAINT fk_alta_creado_por FOREIGN KEY (creado_por) REFERENCES Usuario (id),
  CONSTRAINT fk_alta_actualizado_por FOREIGN KEY (actualizado_por) REFERENCES Usuario (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
