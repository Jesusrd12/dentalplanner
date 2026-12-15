# Base del Informe Técnico Final y Resultados de Validación — Hito Semana 17 (`PB19`)

**Proyecto:** Sistema de Información Web para la gestión integral de la atención de pacientes, historias clínicas digitales y control de citas en Clínica Odontológica Dentaliss (`dentalplanner`)  
**Curso:** Sistemas de Información — Semestre 2026-II  
**Integrantes (Grupo 3):** Roy Jesus Aldair Tipo Catunta (PO), Jhon Deyvis Romario Mamani Machaca (SM), Fabricio Mayta Guzman, Maricarmen Monroy Quispe.

---

## 1. Cumplimiento de Objetivos Específicos

| Objetivo | Resultado alcanzado en el repositorio |
| :--- | :--- |
| **OE1 (Análisis)** | Proceso de atención, usuarios, datos y requerimientos alineados con la NTS N.° 139-MINSA/2018/DGAIN y la Ley N.° 29733. |
| **OE2 (Diseño)** | Proceso TO-BE (`docs/sprint-3/proceso-to-be.md`), modelo de datos ER de 15 tablas (`docs/sprint-3/modelo-datos-er.md` + `database/schema.sql`), casos de uso (`docs/sprint-3/casos-de-uso-sprint3.md`), arquitectura 3 capas y prototipo navegable (`docs/sprint-4/`). |
| **OE3 (Implementación incremental)** | Prototipo funcional web completo con las 6 funcionalidades del alcance (F1 a F6) construidas incrementalmente en los Sprints 1 a 5. |
| **OE4 (Validación)** | Suite automatizada de **42 pruebas** en `backend/test/` (`node --test`) cubriendo validaciones, concurrencia, RBAC, auditoría transaccional y 4 escenarios integrales por rol, más guía de validación manual con datos ficticios (`docs/sprint-6/escenarios-prueba-validacion.md`). |

---

## 2. Resumen de entregas por Sprint (Sprints 0–6)

| Sprint | Semanas | Entregables principales en el repositorio |
| :---: | :---: | :--- |
| **0** | 1–3 | Repositorio GitHub, flujo colaborativo por ramas/PRs y estructura base (`PB00`). |
| **1** | 4–5 | Autenticación JWT + bcrypt, RBAC, odontólogos, sillones y búsqueda de paciente por DNI (`PB01`, `PB02`). |
| **2** | 6–8 | Registro de pacientes sin duplicados, baja lógica y bitácora transaccional `Auditoria_Log` (`PB03`, `PB15`). |
| **3** | 9–10 | Tablas clínicas en `schema.sql`, diagnóstico y plan (`PB05`), procedimientos y observaciones (`PB06`), consentimiento informado (`PB08`), modelo ER, TO-BE y casos de uso (`PB17`). |
| **4** | 11–13 | Planes pendientes con decisión (`PB09`), versionado de planes (`PB10`), historial de atenciones por rol (`PB07`), agenda con control de cruces y filtro por fecha (`PB11`), bloqueos de sillón (`PB20`), arquitectura y base del Informe de Diseño (`PB18`). |
| **5** | 14–15 | Siguiente cita por continuidad y registro de alta clínica (`PB12`), cambio de estado de cita (`PB13`) y 4 reportes básicos de control para gerencia (`PB14`). |
| **6** | 16–17 | Pruebas integrales por escenarios y por rol (`sprint6-scenarios.test.js`), pulido de interfaz, checklist de validación y base del Informe Técnico Final (`PB19`). |

---

## 3. Evidencia de pruebas automatizadas (`npm test`)

* **Herramienta:** Ejecutor nativo `node --test` en `backend/test/`.
* **Suites ejecutadas (11 archivos):**
  * `auth.test.js` — Login bcrypt, expiración JWT, restauración de sesión `/api/auth/me`.
  * `authorization.test.js` — Matriz RBAC en pacientes, DNI y citas.
  * `patientValidation.test.js` — Validación de DNI, correo y fechas.
  * `management.test.js` — Odontólogos (COP único) y sillones (baja lógica).
  * `blocks.test.js` — Bloqueos de sillón, solapes y desactivación lógica.
  * `appointments.test.js` — Cruces por odontólogo/sillón y bloqueos activos.
  * `treatmentPlans.test.js` — Diagnóstico y plan de tratamiento (`PB05`).
  * `procedures.test.js` — Procedimientos y observaciones (`PB06`).
  * `consents.test.js` — Consentimiento informado (`PB08`).
  * `sprint4.test.js` — Pendientes/decisión (`PB09`), versionado (`PB10`), historial por rol (`PB07`).
  * `sprint5.test.js` — Continuidad y alta (`PB12`), estados de cita (`PB13`), reportes (`PB14`).
  * `sprint6-scenarios.test.js` — Escenarios integrales end-to-end para `admin`, `asistente`, `odontologo` y bloqueo de seguridad (`401`/`403`).
* **Resultado consolidado:** 100 % de pruebas aprobadas sin errores ni regresiones.

---

## 4. Guía rápida para demostración en vivo (local)

1. Asegurar MySQL local activo con `database/schema.sql` aplicado en la base `dentalplanner`.
2. Verificar `backend/.env` configurado y ejecutar `npm run dev` dentro de `backend/` (`GET http://localhost:3000/api/health` → `{"status":"ok","database":"connected"}`).
3. Servir `frontend/` en `http://localhost:5500` (`npx serve frontend -l 5500`).
4. Ejecutar los 4 escenarios de `docs/sprint-6/escenarios-prueba-validacion.md` con datos ficticios.
