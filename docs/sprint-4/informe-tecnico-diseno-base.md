# Base del Informe Técnico de Diseño — Hito Semana 13 (`PB18`)

**Curso:** Sistemas de Información — Semestre 2026-II  
**Grupo:** Grupo 3 (Roy Tipo, Jhon Mamani, Fabricio Mayta, Maricarmen Monroy)  
**Organización:** Clínica Odontológica Dentaliss  
**Sprint de cierre:** Sprint 4 (Semanas 11–13)

---

## 1. Propósito del documento

Este documento consolida la estructura técnica base del **Informe Técnico de Diseño** correspondiente al hito de la semana 13, enlazando los artefactos de diseño, el modelo de datos, la arquitectura, las interfaces navegables y la verificación automatizada acumulada hasta el cierre del Sprint 4.

---

## 2. Referencia a artefactos de diseño en el repositorio

| Componente de Diseño | Documento / Archivo en el repositorio | Estado |
| :--- | :--- | :--- |
| Proceso mejorado (TO-BE) | `docs/sprint-3/proceso-to-be.md` | Consolidado |
| Modelo de datos (ER + Diccionario) | `docs/sprint-3/modelo-datos-er.md` + `database/schema.sql` | Consolidado (incluye `PB10`: `plan_padre_id`, `es_actual`) |
| Casos de uso clínicos (Sprint 3) | `docs/sprint-3/casos-de-uso-sprint3.md` | Consolidado |
| Arquitectura del sistema y RBAC | `docs/sprint-4/arquitectura-sistema.md` | Consolidado |
| Prototipo navegable y mapa de pantallas | `docs/sprint-4/prototipo-navegable-ui.md` + `frontend/` | Operativo en local (`http://localhost:5500`) |

---

## 3. Cobertura funcional acumulada al cierre del Sprint 4

| Sprint | Ítems cubiertos | Evidencia técnica en el repositorio |
| :---: | :--- | :--- |
| **Sprint 0** | `PB00` | Repositorio GitHub, flujo por ramas/PRs y estructura modular. |
| **Sprint 1** | `PB01`, `PB02` | `authController.js`, `odontologistController.js`, `chairController.js`, `patientController.js` (búsqueda por DNI), RBAC JWT. |
| **Sprint 2** | `PB03`, `PB15` | Registro de pacientes sin duplicados, columna `activo` en entidades y bitácora transaccional `Auditoria_Log`. |
| **Sprint 3** | `PB05`, `PB06`, `PB08`, `PB17` | Tablas clínicas en `database/schema.sql`; `treatmentPlanController.js`, `procedureController.js`, `consentController.js`; documentación en `docs/sprint-3/`. |
| **Sprint 4** | `PB07`, `PB09`, `PB10`, `PB11`, `PB20`, `PB18` | `historyController.js` (`PB07`), pendientes/decisión y versionado en `treatmentPlanController.js` (`PB09`, `PB10`), agenda con control de cruces y filtro por fecha (`appointmentController.js`, `PB11`), bloqueos de sillón (`blockController.js`, `PB20`) y documentación de diseño en `docs/sprint-4/` (`PB18`). |

> **Alcance reservado para Sprints 5 y 6 (no adelantado):** Siguiente cita desde atención y registro de alta (`PB12`), gestión de cambios de estado de cita (`PB13`), reportes gerenciales (`PB14`) y pruebas integrales finales por escenario/rol con Informe Técnico Final (`PB19`).

---

## 4. Decisiones clave de diseño técnico

1. **Separación de datos clínicos y administrativos (Ley N.° 29733):** El rol `asistente` solo accede a filiación, agenda y bloqueos; únicamente el rol `odontologo` accede al contenido clínico (`Atencion_clinica`, `Plan_tratamiento`, `Consentimiento_informado`, `Procedimiento_clinico`).
2. **Versionado inmutable de planes (`PB10`):** Modificar un plan crea una nueva fila vinculada por `plan_padre_id` con `version` incremental y `es_actual = 1`, preservando las versiones previas (`es_actual = 0`) para auditoría clínica.
3. **Concurrencia segura en agenda y bloqueos (`PB11`, `PB20`):** Las validaciones de solape por odontólogo y consultorio/sillón se ejecutan dentro de transacciones `InnoDB` con bloqueos `FOR UPDATE`, impidiendo reservas dobles o citas sobre sillones en mantenimiento.
4. **Verificación automatizada:** La API cuenta con pruebas automatizadas en `backend/test/` ejecutables con `npm test` (`node --test`), cubriendo autenticación, RBAC, admisión, odontólogos/sillones, bloqueos, citas, diagnóstico/plan, procedimientos, consentimientos, versionado e historial por rol.
