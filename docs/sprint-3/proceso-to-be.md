# Proceso TO-BE — Atención Integral y Registro Clínico (`PB17`)

**Organización:** Clínica Odontológica Dentaliss  
**Marco normativo de referencia:** NTS N.° 139-MINSA/2018/DGAIN (gestión de historia clínica) y Ley N.° 29733 (protección de datos personales).  
**Alcance del Sprint 3:** Flujo mejorado (TO-BE) enfocado en la articulación entre admisión, atención clínica digital, diagnóstico y plan de tratamiento (`PB05`), consentimiento informado (`PB08`) y registro de procedimientos y observaciones (`PB06`).

---

## 1. Mejoras del proceso TO-BE frente a la situación previa (AS-IS)

| Aspecto | Situación previa (AS-IS) | Proceso propuesto (TO-BE) |
| :--- | :--- | :--- |
| Identificación del paciente | Búsqueda manual en archivo físico con riesgo de duplicar historias. | Verificación inmediata por DNI (8 dígitos) y unicidad en base de datos (`Paciente`). |
| Historia clínica y atención | Formatos físicos en papel susceptibles de extravío o deterioro. | Expediente digital único por paciente (`Historia_clinica` + `Atencion_clinica`), accesible solo al rol `odontologo`. |
| Diagnóstico y plan de tratamiento | Anotados en papel sin estado formal ni historial centralizado. | Registro estructurado en `Plan_tratamiento` (`PB05`) con estado inicial `propuesto` y versión `v1`. |
| Consentimiento informado | Difícil de ubicar o verificar antes de iniciar el procedimiento. | Registro explícito en `Consentimiento_informado` (`PB08`) con estado (`propuesto`, `aceptado`, `rechazado`), fecha y observaciones, sincronizado con el plan. |
| Procedimientos y evolución | Anotaciones dispersas en hojas físicas por sesión. | Registro digital por atención en `Procedimiento_clinico` (`PB06`), vinculado opcionalmente al plan de tratamiento. |
| Seguridad y auditoría | Sin control de quién registró o modificó cada dato. | Autenticación JWT, separación estricta de roles (RBAC), baja lógica (`activo`) y bitácora transaccional (`Auditoria_Log`). |

---

## 2. Diagrama del proceso TO-BE (Carriles de responsabilidad)

```mermaid
flowchart TD
    subgraph ADM["Recepción / Admisión (rol: asistente)"]
        A1(["Paciente llega a Clínica Dentaliss"]) --> A2["Buscar paciente por DNI (GET /api/pacientes/dni/:dni)"]
        A2 --> A3{"¿Paciente registrado?"}
        A3 -- No --> A4["Registrar paciente nuevo sin duplicados (POST /api/patients)"]
        A3 -- Sí --> A5["Verificar ficha de identificación"]
        A4 --> A6["Derivar paciente a consultorio"]
        A5 --> A6
    end

    subgraph ODO["Consultorio Odontológico (rol: odontologo)"]
        A6 --> O1["Autenticarse y acceder a módulo clínico (JWT rol odontologo)"]
        O1 --> O2["Evaluar paciente y vincular/abrir Historia y Atención clínica"]
        O2 --> O3["Registrar diagnóstico y plan de tratamiento — PB05 (POST /api/treatment-plans)"]
        O3 --> O4["Explicar diagnóstico, alternativas y plan al paciente"]
        O4 --> O5["Registrar consentimiento informado — PB08 (POST /api/consents)"]
        O5 --> O6{"¿Decisión del paciente?"}
        O6 -- "Aceptado" --> O7["Ejecutar procedimiento odontológico"]
        O7 --> O8["Registrar procedimiento realizado y observaciones — PB06 (POST /api/procedures)"]
        O8 --> O9(["Fin de registro clínico de la sesión"])
        O6 -- "Propuesto / En evaluación" --> O10["Mantener plan en estado propuesto con observaciones"]
        O10 --> O9
        O6 -- "Rechazado" --> O11["Dejar constancia de rechazo y observaciones en Consentimiento_informado"]
        O11 --> O9
    end

    subgraph CTRL["Control y Trazabilidad (Sistema / rol: admin)"]
        O3 -.-> C1["Registrar evento CREATE en Auditoria_Log"]
        O5 -.-> C2["Sincronizar estado en Plan_tratamiento + evento en Auditoria_Log"]
        O8 -.-> C3["Registrar evento CREATE en Auditoria_Log"]
    end
```

---

## 3. Reglas de negocio y seguridad del proceso TO-BE

1. **Separación de funciones (Ley N.° 29733):**
   * El personal de admisión (`asistente`) gestiona únicamente identificación mínima (`Paciente`) y agenda, sin acceso a `Plan_tratamiento`, `Consentimiento_informado` ni `Procedimiento_clinico` (`403 Forbidden`).
   * El registro y consulta clínica de `PB05`, `PB06` y `PB08` están restringidos al rol `odontologo`, filtrado además por su propio perfil profesional (`Odontologo.usuario_id = req.user.sub`).
2. **Integridad antes de ejecutar:**
   * Antes de iniciar el procedimiento, el odontólogo registra el plan (`PB05`) y deja constancia del consentimiento informado (`PB08`) en estado `propuesto`, `aceptado` o `rechazado`.
   * Cuando se registra un consentimiento `aceptado` o `rechazado`, el sistema actualiza el estado del `Plan_tratamiento` en la misma transacción.
3. **Coherencia clínica en procedimientos (`PB06`):**
   * Todo procedimiento se vincula obligatoriamente a una `Atencion_clinica` activa del odontólogo autenticado.
   * Si se asocia un `Plan_tratamiento`, el sistema valida que corresponda al mismo paciente de la atención (`409 Conflict` si no coincide).
4. **Trazabilidad transaccional:**
   * Cada alta clínica escribe simultáneamente el registro principal y su evento en `Auditoria_Log` dentro de una transacción `InnoDB` (si falla cualquier paso, se ejecuta `ROLLBACK`).
