# DentalPlanner

Aplicación inicial para la agenda de una clínica odontológica. Incluye una API REST con Express, autenticación JWT, persistencia MySQL/MariaDB y una página web para iniciar sesión y consultar las próximas citas.

## Requisitos

- Node.js 18 o posterior y npm.
- MySQL 8 o MariaDB compatible con tablas InnoDB, claves foráneas y columnas JSON.

## Configuración

1. Crear la base de datos y sus tablas ejecutando `database/schema.sql` en MySQL/MariaDB.
2. Desde `backend`, copiar `.env.example` a `.env` y configurar acceso a la base, un `JWT_SECRET` aleatorio, `JWT_EXPIRES_IN` (duración del token; por defecto `8h`) y el origen del frontend.
3. Instalar dependencias y ejecutar la API:

   ```powershell
   cd backend
   npm install
   npm run dev
   ```

4. Servir `frontend` con un servidor estático en el origen configurado (por ejemplo, `http://localhost:5500`). Abrir `frontend/index.html`.
5. Comprobar la API y su conexión con la base en `GET http://localhost:3000/api/health`.

No se incluye una cuenta inicial: el despliegue debe crear usuarios con un hash bcrypt y asignarles un rol activo. Se puede generar un hash con `node -e "require('bcrypt').hash('CAMBIAR_PASSWORD', 12).then(console.log)"` desde `backend`; luego se inserta en `Usuario.password_hash` junto a un `rol_id` existente.

## API disponible

- `POST /api/auth/login` — recibe `{ "email": "...", "password": "..." }`, valida bcrypt, audita el acceso exitoso y entrega un JWT con expiración configurada.
- `GET /api/auth/me` — valida el token Bearer y devuelve el usuario y rol activos asociados desde la base de datos.
- `GET /api/pacientes/dni/:dni` — busca un DNI exacto de 8 dígitos; responde `400` si el formato es inválido, `404` si no existe un paciente activo y `200` si lo encuentra. Requiere rol `admin` o `asistente`.
- `GET /api/patients` y `POST /api/patients` — lista y registra pacientes; requieren rol `admin` o `asistente`.
- `GET /api/appointments` — consulta de agenda; permite `admin` y `asistente` para toda la clínica, y `odontologo` únicamente para sus propias citas.
- `POST /api/appointments` — agenda citas; requiere rol `admin` o `asistente`. Valida entidades activas, intervalo, cruces con citas del mismo odontólogo/sillón y bloqueos de mantenimiento; registra la operación en la bitácora.
- `GET /api/agenda/day?date=AAAA-MM-DD` — consulta las citas, bloqueos activos, métricas por estado y los intervalos libres de cada sillón activo para un día; requiere rol `admin`, `asistente` u `odontologo`. Los intervalos se calculan sobre el día calendario completo (00:00–24:00), ya que el esquema no define horario comercial.
- `GET /api/agenda/week?start=AAAA-MM-DD&end=AAAA-MM-DD` — consulta citas y bloqueos activos dentro de un rango exacto de siete días; exige ambas fechas y permite `admin`, `asistente` u `odontologo`. La agenda de odontólogo solo incluye sus propias citas.
- `GET /api/odontologists` — lista odontólogos activos; requiere rol `admin` o `asistente`.
- `POST /api/odontologists` — crea una cuenta de odontólogo y su registro profesional en una transacción; requiere rol `admin`. Valida correo y registro COP únicos y guarda la contraseña con bcrypt.
- `GET /api/chairs` — lista sillones; `admin` ve todos y `asistente` solo los activos.
- `POST /api/chairs` — registra un sillón activo; requiere rol `admin`.
- `PATCH /api/chairs/:id` — actualiza los datos o activa/inactiva lógicamente un sillón; requiere rol `admin`.
- `GET /api/blocks` — lista bloqueos de sillón; `admin` y `asistente` ven todos y `odontologo` solo los activos.
- `POST /api/blocks` — crea un bloqueo de mantenimiento en un sillón activo; exige intervalo y motivo, y responde `409` si se cruza con otro bloqueo o una cita activa. Requiere rol `admin` o `asistente`.
- `PATCH /api/blocks/:id/cancel` — desactiva un bloqueo sin borrarlo; requiere rol `admin` o `asistente`.

Las rutas protegidas exigen JWT válido; los roles fuera de la matriz reciben `403`. El frontend permite consultar la agenda y los bloqueos activos a `admin`, `asistente` y `odontologo`; solo `admin` y `asistente` pueden agendar citas, administrar admisión o crear/desactivar bloqueos. La administración de odontólogos y sillones sigue limitada a `admin`. Las mutaciones de odontólogos, sillones, bloqueos y citas escriben `Auditoria_Log` dentro de la misma transacción. Este MVP aún no expone consulta de bitácora.

Las rutas protegidas esperan `Authorization: Bearer <token>`. Los usuarios y datos clínicos deben administrarse conforme a las políticas de privacidad aplicables. `Auditoria_Log` no admite inactivación porque debe conservar su valor histórico; las demás tablas de entidades incluyen `activo` para permitir baja lógica.

El esquema inicializa los roles `admin`, `odontologo`, `asistente` y `paciente`. Al volver a ejecutar el esquema, los usuarios del rol anterior `recepcionista` se migran a `asistente`.

## GitHub Projects y sprints

Tablero: [DentalPlanner — Sprints 1–5](https://github.com/users/Jesusrd12/projects/1).

Contiene las 14 historias de producto HU-01–HU-14 de los Sprints 1–5, sin tareas de informes académicos. Sus columnas están ordenadas `Product Backlog`, `Sprint Backlog`, `En progreso`, `En revisión` y `Hecho`. HU-01–HU-07 están en `Hecho`; HU-08 está en `En progreso`; HU-09–HU-14 permanecen en `Product Backlog`.
