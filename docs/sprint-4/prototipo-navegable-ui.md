# Prototipo Navegable y Guía de Interfaces — Sprint 4 (`PB18`)

**Proyecto:** Clínica Odontológica Dentaliss (`dentalplanner`)  
**Interfaz web:** `frontend/index.html`, `frontend/css/styles.css`, `frontend/js/app.js`  
**URL local del prototipo:** `http://localhost:5500` (consumiendo API en `http://localhost:3000/api`)

---

## 1. Mapa de navegación del prototipo por rol

```mermaid
flowchart LR
    LOGIN["Pantalla de Acceso<br/>(Login con correo y contraseña)"] --> AUTH{"Validación JWT<br/>y rol activo"}

    AUTH -- "rol: admin" --> D_ADM["Panel Agenda + Acciones de Administrador"]
    D_ADM --> P_CLN["Administrar clínica<br/>(Odontólogos COP y Sillones)"]
    D_ADM --> P_PAT["Admisión<br/>(Buscar DNI + Registrar paciente)"]
    D_ADM --> P_BLK["Bloqueos de sillón (PB20)"]
    D_ADM --> P_APP["Agendar cita con control de cruces (PB11)"]
    D_ADM --> P_HIS_A["Historial paciente (resumen administrativo, PB07)"]

    AUTH -- "rol: asistente" --> D_ASI["Panel Agenda + Acciones de Admisión"]
    D_ASI --> P_PAT2["Admisión<br/>(Buscar DNI + Registrar paciente)"]
    D_ASI --> P_BLK2["Bloqueos de sillón (PB20)"]
    D_ASI --> P_APP2["Agendar cita (PB11)"]
    D_ASI --> P_HIS_S["Historial paciente (solo filiación y citas, PB07)"]

    AUTH -- "rol: odontologo" --> D_ODO["Panel Agenda Personal + Módulo Clínico"]
    D_ODO --> P_PLAN["Diagnóstico y plan (PB05)"]
    D_ODO --> P_PEND["Pendientes y versiones (PB09 / PB10)"]
    D_ODO --> P_CONS["Consentimiento informado (PB08)"]
    D_ODO --> P_PROC["Procedimientos realizados (PB06)"]
    D_ODO --> P_HIS_O["Historial paciente (clínico completo, PB07)"]
    D_ODO --> P_BLK_R["Consulta de bloqueos activos (solo lectura)"]
```

---

## 2. Inventario de pantallas y paneles navegables (Sprints 1–4)

| Pantalla / Panel | ID en `index.html` | Roles con acceso | Funcionalidad principal |
| :--- | :--- | :--- | :--- |
| **Inicio de sesión** | `#login-view` | Todos (público) | Autenticación JWT (`POST /api/auth/login`), manejo de errores genérico (`401`) y restauración de sesión (`GET /api/auth/me`). |
| **Agenda principal y filtro por fecha** | `#dashboard-view` + `#agenda-filter-form` | `admin`, `asistente`, `odontologo` | Lista próximas citas o citas de una fecha específica (`GET /api/appointments?fecha=AAAA-MM-DD`, `PB11`). El odontólogo solo visualiza sus propias citas. |
| **Admisión (DNI y registro)** | `#patient-registration-panel` | `admin`, `asistente` | Búsqueda exacta por DNI de 8 dígitos (`PB02`) y registro de paciente nuevo sin duplicados (`PB03`). |
| **Personal y sillones** | `#clinic-management-panel` | `admin` | Registro de odontólogos con COP (`PB01`), alta/activación/desactivación lógica de sillones. |
| **Bloqueos de sillón** | `#block-management-panel` | `admin`, `asistente` (gestión); `odontologo` (lectura) | Alta de bloqueos de mantenimiento con validación de solapes y desactivación lógica (`PB20`). |
| **Agendar cita** | `#appointment-panel` | `admin`, `asistente` | Selección de paciente, odontólogo y sillón activos con horario inicio/fin; impide cruces con citas o bloqueos (`PB11`). |
| **Diagnóstico y plan** | `#treatment-plan-panel` | `odontologo` | Registro y consulta de diagnóstico y plan propuesto en versión inicial `v1` (`PB05`). |
| **Pendientes y versiones** | `#plan-followup-panel` | `odontologo` | Listado de planes en estado `propuesto`, registro de decisión con comentario (`PB09`), creación de nuevas versiones y tabla histórica (`PB10`). |
| **Consentimiento informado** | `#consent-panel` | `odontologo` | Registro de estado (`propuesto`, `aceptado`, `rechazado`), fecha de decisión y observaciones (`PB08`). |
| **Procedimientos** | `#procedure-panel` | `odontologo` | Registro de procedimientos ejecutados y observaciones por atención clínica (`PB06`). |
| **Historial del paciente** | `#history-panel` | `admin`, `asistente`, `odontologo` | Consulta del historial adaptada al rol según Ley N.° 29733 (`PB07`). |

---

## 3. Criterios de diseño UX/UI aplicados

* **Diseño limpio y responsivo:** Paleta clínica sobria (teal `#168b7e` / texto `#173c43` / fondo `#f3f8f7`), tarjetas con bordes suaves y adaptación a pantallas móviles (`@media (max-width: 600px)`).
* **Accesibilidad básica:** Atributos `aria-expanded`, `aria-controls`, `aria-labelledby`, `role="status"` y `aria-live="polite"` para retroalimentación inmediata en formularios y tablas.
* **Prevención de errores en cliente y servidor:** Validación de tipos (`datetime-local`, `date`, `pattern="[0-9]{8}"`, `maxlength`) complementada siempre con validaciones estrictas en los controladores Express.
