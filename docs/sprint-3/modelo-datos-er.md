# Modelo de Datos (Entidad-Relación) — Sprint 3 (`PB17`)

**Proyecto:** Sistema de Información Web para la gestión integral de la atención de pacientes, historias clínicas digitales y control de citas en Clínica Odontológica Dentaliss (`dentalplanner`)  
**Referencia técnica:** `database/schema.sql` (MySQL 8 / MariaDB, motor `InnoDB`, juego de caracteres `utf8mb4_unicode_ci`)  
**Alcance:** Núcleo relacional vigente e incorporación del módulo clínico del Sprint 3 (`PB05`, `PB06`, `PB08`, `PB17`).

---

## 1. Principios de diseño aplicados

1. **Integridad referencial:** Todas las entidades usan motor `InnoDB` con llaves primarias `AUTO_INCREMENT` (`BIGINT UNSIGNED` en entidades principales, `INT UNSIGNED` en `Rol`) y llaves foráneas explícitas.
2. **Inactivación lógica (sin borrado físico):** Las tablas de entidades incluyen `activo TINYINT(1) NOT NULL DEFAULT 1` para conservar trazabilidad histórica.
3. **Auditoría y trazabilidad:** Las tablas clínicas incluyen `creado_por` y `actualizado_por` (FK hacia `Usuario.id`), además de `creado_en` y `actualizado_en`. Las operaciones de creación/modificación registran un evento transaccional en `Auditoria_Log` (tabla inmutable, sin baja lógica).
4. **Control de duplicados:** Restricciones `UNIQUE` en `Rol.nombre`, `Usuario.email`, `Paciente.dni`, `Paciente.email`, `Odontologo.usuario_id`, `Odontologo.registro_profesional`, `Consultorio_sillon.codigo`, `Historia_clinica.paciente_id` y `Historia_clinica.numero_historia`.

---

## 2. Diagrama Entidad-Relación (ER)

```mermaid
erDiagram
    Rol ||--o{ Usuario : "asigna"
    Usuario ||--o| Odontologo : "perfil profesional"
    Usuario ||--o{ Auditoria_Log : "registra evento"

    Paciente ||--o| Historia_clinica : "posee"
    Paciente ||--o{ Cita : "agenda"
    Odontologo ||--o{ Cita : "atiende"
    Consultorio_sillon ||--o{ Cita : "asigna sillon"
    Consultorio_sillon ||--o{ Bloqueo_horario : "bloquea"
    Odontologo ||--o{ Bloqueo_horario : "bloquea"

    Historia_clinica ||--o{ Atencion_clinica : "contiene"
    Paciente ||--o{ Atencion_clinica : "recibe"
    Odontologo ||--o{ Atencion_clinica : "realiza"
    Cita ||--o{ Atencion_clinica : "origina (opcional)"

    Atencion_clinica ||--o{ Plan_tratamiento : "genera (PB05)"
    Paciente ||--o{ Plan_tratamiento : "corresponde"
    Odontologo ||--o{ Plan_tratamiento : "propone"

    Plan_tratamiento ||--o{ Consentimiento_informado : "registra decision (PB08)"

    Atencion_clinica ||--o{ Procedimiento_clinico : "registra ejecucion (PB06)"
    Plan_tratamiento ||--o{ Procedimiento_clinico : "vincula (opcional)"
    Odontologo ||--o{ Procedimiento_clinico : "ejecuta"

    Rol {
        int id PK
        varchar nombre UK
        tinyint activo
    }

    Usuario {
        bigint id PK
        int rol_id FK
        varchar email UK
        varchar password_hash
        varchar nombres
        varchar apellidos
        tinyint activo
    }

    Paciente {
        bigint id PK
        varchar dni UK
        varchar nombres
        varchar apellidos
        varchar email UK
        date fecha_nacimiento
        tinyint activo
    }

    Odontologo {
        bigint id PK
        bigint usuario_id FK
        varchar registro_profesional UK
        varchar especialidad
        tinyint activo
    }

    Historia_clinica {
        bigint id PK
        bigint paciente_id FK
        varchar numero_historia UK
        text antecedentes_generales
        text alergias
        bigint creado_por FK
        bigint actualizado_por FK
        tinyint activo
    }

    Atencion_clinica {
        bigint id PK
        bigint historia_clinica_id FK
        bigint paciente_id FK
        bigint odontologo_id FK
        bigint cita_id FK
        datetime fecha_atencion
        varchar motivo_consulta
        text anamnesis
        text antecedentes
        text examen_bucal
        text observaciones
        bigint creado_por FK
        bigint actualizado_por FK
        tinyint activo
    }

    Plan_tratamiento {
        bigint id PK
        bigint atencion_clinica_id FK
        bigint paciente_id FK
        bigint odontologo_id FK
        text diagnostico
        text plan_propuesto
        enum estado
        int version
        text observaciones
        bigint creado_por FK
        bigint actualizado_por FK
        tinyint activo
    }

    Consentimiento_informado {
        bigint id PK
        bigint plan_tratamiento_id FK
        enum estado
        datetime fecha_decision
        text observaciones
        bigint creado_por FK
        bigint actualizado_por FK
        tinyint activo
    }

    Procedimiento_clinico {
        bigint id PK
        bigint atencion_clinica_id FK
        bigint plan_tratamiento_id FK
        bigint odontologo_id FK
        datetime fecha_procedimiento
        varchar procedimiento
        text detalle
        text observaciones
        bigint creado_por FK
        bigint actualizado_por FK
        tinyint activo
    }

    Auditoria_Log {
        bigint id PK
        bigint usuario_id FK
        varchar accion
        varchar entidad
        bigint entidad_id
        json detalles
        timestamp creado_en
    }
```

---

## 3. Diccionario de tablas del módulo clínico (Sprint 3)

### 3.1. `Historia_clinica`
Centraliza el expediente clínico único por paciente (relación 1:1 con `Paciente`).

| Columna | Tipo | Restricciones / Descripción |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | PK, `AUTO_INCREMENT`. |
| `paciente_id` | `BIGINT UNSIGNED` | `NOT NULL`, `UNIQUE`, FK -> `Paciente(id)`. |
| `numero_historia` | `VARCHAR(40)` | `NULL`, `UNIQUE` (por defecto `HC-<DNI>` al abrirse automáticamente). |
| `antecedentes_generales` | `TEXT` | Antecedentes médicos/odontológicos generales del paciente. |
| `alergias` | `TEXT` | Alergias registradas. |
| `observaciones` | `TEXT` | Notas generales de la historia clínica. |
| `creado_por` / `actualizado_por` | `BIGINT UNSIGNED` | FK -> `Usuario(id)`. |
| `activo` | `TINYINT(1)` | `NOT NULL DEFAULT 1` (baja lógica). |
| `creado_en` / `actualizado_en` | `TIMESTAMP` | Sellos temporales de creación y actualización. |

### 3.2. `Atencion_clinica`
Registra cada consulta o evaluación odontológica dentro de la historia clínica.

| Columna | Tipo | Restricciones / Descripción |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | PK, `AUTO_INCREMENT`. |
| `historia_clinica_id` | `BIGINT UNSIGNED` | `NOT NULL`, FK -> `Historia_clinica(id)`. |
| `paciente_id` | `BIGINT UNSIGNED` | `NOT NULL`, FK -> `Paciente(id)`. |
| `odontologo_id` | `BIGINT UNSIGNED` | `NOT NULL`, FK -> `Odontologo(id)`. |
| `cita_id` | `BIGINT UNSIGNED` | `NULL`, FK -> `Cita(id)` (vínculo opcional con la agenda). |
| `fecha_atencion` | `DATETIME` | `NOT NULL DEFAULT CURRENT_TIMESTAMP`. |
| `motivo_consulta` | `VARCHAR(255)` | Motivo principal de la visita. |
| `anamnesis` | `TEXT` | `NOT NULL`. Relato clínico y síntomas del paciente. |
| `antecedentes` | `TEXT` | Antecedentes relevantes de la atención. |
| `examen_bucal` | `TEXT` | `NOT NULL`. Hallazgos del examen bucodental. |
| `observaciones` | `TEXT` | Observaciones clínicas adicionales. |
| `creado_por` / `actualizado_por` | `BIGINT UNSIGNED` | FK -> `Usuario(id)`. |
| `activo` | `TINYINT(1)` | `NOT NULL DEFAULT 1`. |

### 3.3. `Plan_tratamiento` (`PB05`)
Almacena el diagnóstico odontológico y el plan de tratamiento propuesto al paciente.

| Columna | Tipo | Restricciones / Descripción |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | PK, `AUTO_INCREMENT`. |
| `atencion_clinica_id` | `BIGINT UNSIGNED` | `NOT NULL`, FK -> `Atencion_clinica(id)`. |
| `paciente_id` | `BIGINT UNSIGNED` | `NOT NULL`, FK -> `Paciente(id)`. |
| `odontologo_id` | `BIGINT UNSIGNED` | `NOT NULL`, FK -> `Odontologo(id)`. |
| `diagnostico` | `TEXT` | `NOT NULL`. Diagnóstico formulado por el odontólogo. |
| `plan_propuesto` | `TEXT` | `NOT NULL`. Detalle del plan de tratamiento propuesto. |
| `estado` | `ENUM` | `'propuesto'`, `'aceptado'`, `'rechazado'`, `'en_curso'`, `'finalizado'` (`DEFAULT 'propuesto'`). |
| `version` | `INT UNSIGNED` | `NOT NULL DEFAULT 1`. Control de versión del plan. |
| `observaciones` | `TEXT` | Comentarios para informar al paciente o seguimiento clínico. |
| `creado_por` / `actualizado_por` | `BIGINT UNSIGNED` | FK -> `Usuario(id)`. |
| `activo` | `TINYINT(1)` | `NOT NULL DEFAULT 1`. |

### 3.4. `Consentimiento_informado` (`PB08`)
Deja constancia auditable de la decisión del paciente frente a un plan de tratamiento antes de iniciar procedimientos.

| Columna | Tipo | Restricciones / Descripción |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | PK, `AUTO_INCREMENT`. |
| `plan_tratamiento_id` | `BIGINT UNSIGNED` | `NOT NULL`, FK -> `Plan_tratamiento(id)`. |
| `estado` | `ENUM` | `'propuesto'`, `'aceptado'`, `'rechazado'` (`DEFAULT 'propuesto'`). |
| `fecha_decision` | `DATETIME` | Fecha y hora de la decisión (se completa automáticamente con `CURRENT_TIMESTAMP` al registrar `aceptado` o `rechazado` si no se envía explícitamente). |
| `observaciones` | `TEXT` | Constancia de explicación de riesgos, alternativas o motivo de rechazo. |
| `creado_por` / `actualizado_por` | `BIGINT UNSIGNED` | FK -> `Usuario(id)`. |
| `activo` | `TINYINT(1)` | `NOT NULL DEFAULT 1`. |

### 3.5. `Procedimiento_clinico` (`PB06`)
Registra los procedimientos odontológicos ejecutados y las observaciones de evolución por atención.

| Columna | Tipo | Restricciones / Descripción |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | PK, `AUTO_INCREMENT`. |
| `atencion_clinica_id` | `BIGINT UNSIGNED` | `NOT NULL`, FK -> `Atencion_clinica(id)`. |
| `plan_tratamiento_id` | `BIGINT UNSIGNED` | `NULL`, FK -> `Plan_tratamiento(id)` (vínculo opcional validado por paciente). |
| `odontologo_id` | `BIGINT UNSIGNED` | `NOT NULL`, FK -> `Odontologo(id)`. |
| `fecha_procedimiento` | `DATETIME` | `NOT NULL DEFAULT CURRENT_TIMESTAMP`. |
| `procedimiento` | `VARCHAR(255)` | `NOT NULL`. Nombre/descripción del procedimiento ejecutado. |
| `detalle` | `TEXT` | Detalle técnico o materiales aplicados. |
| `observaciones` | `TEXT` | Evolución, indicaciones y observaciones de la sesión. |
| `creado_por` / `actualizado_por` | `BIGINT UNSIGNED` | FK -> `Usuario(id)`. |
| `activo` | `TINYINT(1)` | `NOT NULL DEFAULT 1`. |

---

## 4. Tablas complementarias existentes en `database/schema.sql`

* **Seguridad y recursos:** `Rol`, `Usuario`, `Odontologo`, `Consultorio_sillon`.
* **Admisión y agenda:** `Paciente`, `Cita`, `Bloqueo_horario`, `Plantilla_recordatoria`.
* **Trazabilidad:** `Auditoria_Log` (registra `usuario_id`, `accion`, `entidad`, `entidad_id`, `detalles` JSON y `creado_en`).
