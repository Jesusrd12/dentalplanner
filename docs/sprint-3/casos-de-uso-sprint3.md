# Casos de Uso — Sprint 3 (`PB05`, `PB06`, `PB08` / `PB17`)

**Proyecto:** Clínica Odontológica Dentaliss (`dentalplanner`)  
**Alcance:** Especificación de los casos de uso implementados en el Sprint 3 y su relación con el paciente y la historia clínica.

---

## 1. Diagrama de Casos de Uso (Sprint 3)

```mermaid
flowchart LR
    ODO(("Odontólogo<br/>(rol: odontologo)"))
    ADM(("Admisión<br/>(rol: asistente)"))

    subgraph SYS["Sistema Web DentalPlanner — Alcance Sprint 3"]
        UC0["Identificar / Registrar paciente<br/>(Prerrequisito: PB02 / PB03)"]
        UC1["CU-01: Registrar y consultar diagnóstico<br/>y plan de tratamiento (PB05)"]
        UC2["CU-02: Registrar y consultar<br/>consentimiento informado (PB08)"]
        UC3["CU-03: Registrar y consultar procedimientos<br/>realizados y observaciones (PB06)"]
        AUD["Registrar trazabilidad<br/>en Auditoria_Log"]
    end

    ADM --> UC0
    ODO --> UC1
    ODO --> UC2
    ODO --> UC3

    UC1 -. "<<include>>" .-> AUD
    UC2 -. "<<include>>" .-> AUD
    UC3 -. "<<include>>" .-> AUD
    UC2 -. "<<extend / asociado a>>" .-> UC1
    UC3 -. "<<asociado a atención/plan>>" .-> UC1
```

---

## 2. Especificación de Casos de Uso

### CU-01: Registrar y consultar diagnóstico y plan de tratamiento (`PB05`)

* **Actor principal:** Odontólogo (`rol: odontologo`).
* **Propósito:** Registrar el diagnóstico odontológico y el plan de tratamiento propuesto para un paciente, dejándolo disponible para informarlo al paciente y continuar con su consentimiento.
* **Precondiciones:**
  1. El usuario inició sesión con JWT válido y rol `odontologo` activo con perfil en `Odontologo`.
  2. Existe al menos un `Paciente` activo registrado previamente por admisión.
* **Flujo principal:**
  1. El odontólogo abre el panel **Diagnóstico y plan** en la interfaz web.
  2. El sistema consulta `GET /api/treatment-plans/options` y `GET /api/treatment-plans` para mostrar pacientes activos, atenciones previas del odontólogo y planes ya registrados.
  3. El odontólogo selecciona el paciente, opcionalmente una atención clínica existente, e ingresa `diagnostico`, `plan_propuesto` y `observaciones` (opcional).
  4. El odontólogo envía el formulario (`POST /api/treatment-plans`).
  5. El backend valida los campos obligatorios y verifica en transacción que el odontólogo y el paciente estén activos.
  6. Si no se especificó `atencion_clinica_id`, el sistema verifica o abre la `Historia_clinica` del paciente y crea la `Atencion_clinica` correspondiente.
  7. El sistema inserta el registro en `Plan_tratamiento` con `estado = 'propuesto'`, `version = 1`, `creado_por` y `actualizado_por`, y registra el evento `CREATE` en `Auditoria_Log`.
  8. El sistema confirma el registro (`201 Created`) y actualiza la tabla de planes en pantalla.
* **Flujos alternos y validaciones:**
  * Token ausente/expirado -> `401 Unauthorized`.
  * Rol distinto de `odontologo` (`admin`, `asistente`, `paciente`) -> `403 Forbidden`.
  * Paciente, diagnóstico o plan faltante/inválido -> `400 Bad Request`.
  * Paciente inactivo o atención clínica de otro paciente -> `409 Conflict`.
* **Postcondiciones:** Queda persistido un `Plan_tratamiento` en estado `propuesto` con su trazabilidad en `Auditoria_Log`.

---

### CU-02: Registrar y consultar consentimiento informado (`PB08`)

* **Actor principal:** Odontólogo (`rol: odontologo`).
* **Propósito:** Dejar constancia formal de la decisión del paciente (`propuesto`, `aceptado` o `rechazado`), fecha y observaciones respecto a un plan de tratamiento antes de iniciar el procedimiento.
* **Precondiciones:**
  1. El odontólogo está autenticado con JWT válido y perfil activo.
  2. Existe al menos un `Plan_tratamiento` activo perteneciente al odontólogo.
* **Flujo principal:**
  1. El odontólogo abre el panel **Consentimiento informado**.
  2. El sistema consulta `GET /api/consents/options` y `GET /api/consents` para listar los planes de tratamiento del odontólogo y los consentimientos previos.
  3. El odontólogo selecciona el plan de tratamiento, elige el estado (`propuesto`, `aceptado` o `rechazado`), ingresa opcionalmente `fecha_decision` y `observaciones`, y envía (`POST /api/consents`).
  4. El backend valida el estado permitido y verifica en transacción que el plan exista, esté activo y pertenezca al odontólogo autenticado.
  5. El sistema inserta el registro en `Consentimiento_informado` (si el estado es `aceptado` o `rechazado` y no se envió fecha, asigna `CURRENT_TIMESTAMP`), actualiza `Plan_tratamiento.estado` y registra el evento `CREATE` en `Auditoria_Log`.
  6. El sistema responde `201 Created` y actualiza la tabla de consentimientos.
* **Flujos alternos y validaciones:**
  * Estado fuera de `{propuesto, aceptado, rechazado}` o fecha con formato inválido -> `400 Bad Request`.
  * Plan de tratamiento perteneciente a otro odontólogo -> `403 Forbidden`.
  * Plan inexistente -> `404 Not Found`; plan inactivo -> `409 Conflict`.
* **Postcondiciones:** El consentimiento queda persistido en `Consentimiento_informado`, sincronizado en `Plan_tratamiento.estado` y auditado en `Auditoria_Log`.

---

### CU-03: Registrar y consultar procedimientos realizados y observaciones (`PB06`)

* **Actor principal:** Odontólogo (`rol: odontologo`).
* **Propósito:** Registrar los procedimientos odontológicos ejecutados durante una atención clínica junto con su detalle y observaciones para completar la historia clínica.
* **Precondiciones:**
  1. El odontólogo está autenticado con JWT válido y perfil activo.
  2. Existe al menos una `Atencion_clinica` activa del odontólogo.
* **Flujo principal:**
  1. El odontólogo abre el panel **Procedimientos**.
  2. El sistema consulta `GET /api/procedures/options` y `GET /api/procedures` para cargar atenciones clínicas, planes asociados y procedimientos previos.
  3. El odontólogo selecciona la atención clínica, opcionalmente el plan de tratamiento del mismo paciente, ingresa `procedimiento`, `fecha_procedimiento` (opcional), `detalle` (opcional) y `observaciones` (opcional), y envía (`POST /api/procedures`).
  4. El backend valida los campos y verifica en transacción que la atención pertenezca al odontólogo y que, si se envía `plan_tratamiento_id`, corresponda al mismo paciente.
  5. El sistema inserta en `Procedimiento_clinico` con `creado_por`/`actualizado_por` y registra el evento `CREATE` en `Auditoria_Log`.
  6. El sistema responde `201 Created` y actualiza la tabla de procedimientos registrados.
* **Flujos alternos y validaciones:**
  * Atención o procedimiento faltante, o formato de fecha inválido -> `400 Bad Request`.
  * Atención perteneciente a otro odontólogo -> `403 Forbidden`.
  * Atención o plan inexistente -> `404 Not Found`; plan de otro paciente o registro inactivo -> `409 Conflict`.
* **Postcondiciones:** Queda registrado el procedimiento y las observaciones en `Procedimiento_clinico` con trazabilidad en `Auditoria_Log`.

---

## 3. Matriz de trazabilidad del Sprint 3

| Ítem | Caso de uso / Entregable | Tablas MySQL | Endpoints API | Pruebas automatizadas |
| :--- | :--- | :--- | :--- | :--- |
| **PB05** | CU-01: Diagnóstico y plan de tratamiento | `Historia_clinica`, `Atencion_clinica`, `Plan_tratamiento`, `Auditoria_Log` | `GET/POST /api/treatment-plans` (`/api/planes-tratamiento`), `GET .../options` | `backend/test/treatmentPlans.test.js` |
| **PB06** | CU-03: Procedimientos y observaciones | `Procedimiento_clinico`, `Atencion_clinica`, `Plan_tratamiento`, `Auditoria_Log` | `GET/POST /api/procedures` (`/api/procedimientos`), `GET .../options` | `backend/test/procedures.test.js` |
| **PB08** | CU-02: Consentimiento informado | `Consentimiento_informado`, `Plan_tratamiento`, `Auditoria_Log` | `GET/POST /api/consents` (`/api/consentimientos`), `GET .../options` | `backend/test/consents.test.js` |
| **PB17** | Modelo ER, Proceso TO-BE y Casos de uso | `database/schema.sql` (14 tablas `InnoDB` / `utf8mb4`) | Documentación en `docs/sprint-3/` | Validación de consistencia + suite `npm test` |
