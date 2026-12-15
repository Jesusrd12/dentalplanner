# Arquitectura del Sistema — Sprint 4 (`PB18`)

**Proyecto:** Sistema de Información Web para Clínica Odontológica Dentaliss (`dentalplanner`)  
**Hito:** Informe Técnico de Diseño (Semana 13 — cierre del Sprint 4)  
**Alcance:** Arquitectura cliente-servidor implementada hasta el Sprint 4 (Sprints 1–4).

---

## 1. Vista general de la arquitectura (3 capas)

El sistema adopta una arquitectura web modular en tres capas desacopladas:

1. **Capa de Presentación (`frontend/`):** Aplicación web de una sola página (SPA) en HTML5, CSS3 y JavaScript estándar (`index.html`, `css/styles.css`, `js/app.js`). Consume la API REST mediante `fetch` con encabezado `Authorization: Bearer <token>` y adapta dinámicamente los controles visibles según el rol autenticado (`admin`, `asistente`, `odontologo`).
2. **Capa de Aplicación / API REST (`backend/`):** Servidor Node.js + Express (`server.js`) organizado por middlewares (`authJwt.js`, `checkRole.js`), rutas (`src/routes/*`), controladores (`src/controllers/*`) y utilitarios (`src/utils/dateTime.js`). Gestiona validación de entradas, control de acceso basado en roles (RBAC), transacciones ACID y registro auditable.
3. **Capa de Persistencia (`database/`):** Base de datos relacional MySQL 8 / MariaDB (`dentalplanner`, motor `InnoDB`, `utf8mb4_unicode_ci`) accedida mediante pool de conexiones `mysql2/promise` (`src/config/db.js`) con consultas SQL parametrizadas (prevención de inyección SQL) y bloqueos pesimistas (`SELECT ... FOR UPDATE`) para evitar cruces de citas y bloqueos.

---

## 2. Diagrama de Arquitectura

```mermaid
flowchart TB
    subgraph CLI["Capa de Presentación — Navegador Web (http://localhost:5500)"]
        UI["SPA HTML / CSS / JS<br/>frontend/index.html + js/app.js"]
    end

    subgraph API["Capa de Aplicación — API REST Node.js + Express (http://localhost:3000/api)"]
        CORS["CORS (FRONTEND_ORIGIN) + JSON Parser"]
        JWT["Middleware authJwt.js (JWT HS256)"]
        RBAC["Middleware checkRole.js (RBAC)"]

        subgraph MOD_ADM["Módulos de Acceso, Admisión y Agenda"]
            R_AUTH["/auth (login, me)"]
            R_PAT["/patients · /pacientes (PB02, PB03)"]
            R_CLN["/odontologists · /chairs (PB01)"]
            R_BLK["/blocks · /bloqueos (PB20)"]
            R_APP["/appointments (PB11)"]
        end

        subgraph MOD_CLIN["Módulos Clínicos y Seguimiento"]
            R_PLAN["/treatment-plans (PB05, PB09, PB10)"]
            R_CONS["/consents (PB08)"]
            R_PROC["/procedures (PB06)"]
            R_HIST["/history · /historial (PB07)"]
        end
    end

    subgraph DB["Capa de Datos — MySQL 8 InnoDB (dentalplanner)"]
        POOL["Pool mysql2/promise (src/config/db.js)"]
        T_SEC["Rol · Usuario · Odontologo · Consultorio_sillon"]
        T_AGE["Paciente · Cita · Bloqueo_horario"]
        T_CLI["Historia_clinica · Atencion_clinica · Plan_tratamiento<br/>Consentimiento_informado · Procedimiento_clinico"]
        T_AUD["Auditoria_Log (inmutable)"]
    end

    UI -->|HTTPS/HTTP JSON + Bearer JWT| CORS
    CORS --> JWT --> RBAC
    RBAC --> MOD_ADM
    RBAC --> MOD_CLIN
    MOD_ADM --> POOL
    MOD_CLIN --> POOL
    POOL --> T_SEC
    POOL --> T_AGE
    POOL --> T_CLI
    POOL --> T_AUD
```

---

## 3. Matriz de Seguridad y Permisos (RBAC)

El sistema implementa protección de datos personales alineada con la Ley N.° 29733: contraseñas con `bcrypt` (cost 12), tokens JWT firmados con `HS256` y expiración configurable (`JWT_EXPIRES_IN`), y control estricto por rol:

| Módulo / Recurso | `admin` | `asistente` (admisión) | `odontologo` | `paciente` |
| :--- | :---: | :---: | :---: | :---: |
| `POST /api/auth/login` · `GET /api/auth/me` | Sí | Sí | Sí | Sin vista web |
| `GET/POST /api/odontologists` · `POST/PATCH /api/chairs` (`PB01`) | Sí | Solo lectura (`GET`) | `403` | `403` |
| `GET /api/pacientes/dni/:dni` · `GET/POST /api/patients` (`PB02`, `PB03`) | Sí | Sí | `403` | `403` |
| `GET/POST /api/appointments` (`PB11`) | Consulta global + agendar | Consulta global + agendar | Solo sus propias citas (`GET`) | `403` |
| `GET/POST /api/blocks` · `PATCH /api/blocks/:id/cancel` (`PB20`) | Sí | Sí | Solo lectura de activos | `403` |
| `GET/POST /api/treatment-plans` + `/pending` + `/decision` + `/versions` (`PB05`, `PB09`, `PB10`) | `403` | `403` | Sí (solo sus pacientes/planes) | `403` |
| `GET/POST /api/consents` (`PB08`) | `403` | `403` | Sí (solo sus planes) | `403` |
| `GET/POST /api/procedures` (`PB06`) | `403` | `403` | Sí (solo sus atenciones) | `403` |
| `GET /api/history/patient/:pacienteId` (`PB07`) | Filiación + citas + conteos resumen | Filiación + citas (sin datos clínicos) | Historial clínico completo | `403` |

---

## 4. Control de concurrencia y trazabilidad en Agenda (`PB11`) y Bloqueos (`PB20`)

1. **Transacciones `InnoDB` con `FOR UPDATE`:** Al crear una cita (`POST /api/appointments`) o un bloqueo (`POST /api/blocks`), el backend inicia una transacción y bloquea las filas de `Paciente`, `Odontologo`, `Consultorio_sillon`, `Cita` y `Bloqueo_horario` relevantes antes de verificar solapes (`inicio < ? AND fin > ?`).
2. **Prevención de cruces:** Se responde `409 Conflict` si existe otra cita activa (`estado NOT IN ('cancelada', 'no_asistio')`) para el mismo odontólogo o sillón, o si existe un bloqueo de mantenimiento activo en ese horario.
3. **Baja lógica y auditoría:** Los bloqueos se desactivan con `PATCH /api/blocks/:id/cancel` (`activo = 0`) sin borrarse; cada operación escribe `Auditoria_Log` dentro de la misma transacción.
