# Escenarios de Prueba por Rol y Checklist de Validación — Sprint 6 (`PB19`)

**Proyecto:** Sistema de Información Web — Clínica Odontológica Dentaliss (`dentalplanner`)  
**Hito:** Informe Técnico Final + Prototipo Funcional Validado (Semana 17)  
**Criterio normativo:** Pruebas realizadas únicamente con datos ficticios, verificando control de acceso por rol (Ley N.° 29733), trazabilidad en `Auditoria_Log` y baja lógica (`activo`).

---

## 1. Datos ficticios recomendados para demostración local

| Entidad | Valores ficticios de prueba |
| :--- | :--- |
| **Administrador (`admin`)** | `admin@dentaliss.com` / `Admin123` |
| **Odontólogo (`odontologo`)** | `odonto@dentaliss.com` / `Odonto123` / COP `COP-1001` / Especialidad `Odontología General` |
| **Sillón (`Consultorio_sillon`)** | Código `S-01` / Nombre `Consultorio 1 - Sillón A` |
| **Paciente (`Paciente`)** | DNI `71234567` / `Lucía Quispe` / `lucia.quispe@demo.test` / Teléfono `951000111` |

---

## 2. Escenarios funcionales por rol

### Escenario 1 — Administrador (`admin`)
1. **Gestión clínica (`PB01`):** Inicia sesión, abre **Administrar clínica**, registra al odontólogo (`COP-1001`) y el sillón (`S-01`), y prueba desactivar/activar lógicamente el sillón.
2. **Admisión y agenda (`PB02`, `PB03`, `PB11`, `PB20`, `PB13`):** Busca paciente por DNI, registra a `Lucía Quispe`, crea un bloqueo de mantenimiento en `S-01`, verifica que agendar una cita en ese horario devuelve `409 Conflict`, agenda una cita en horario libre y cambia su estado a `confirmada` o `completada`.
3. **Reportes de control (`PB14`):** Abre **Reportes de control**, filtra por rango de fechas y verifica las 4 tablas (atenciones por periodo, planes por estado, tratamientos más frecuentes y citas por estado).
4. **Restricción clínica (`PB07` + Ley N.° 29733):** Abre **Historial paciente** y confirma que solo ve filiación, citas y conteos resumen (sin notas clínicas sensibles) y que no tiene acceso a paneles clínicos del odontólogo.

### Escenario 2 — Personal de Admisión (`asistente`)
1. **Identificación y registro (`PB02`, `PB03`):** Verifica DNI de 8 dígitos (error `400` con formato inválido, `404` si no existe, `200` si existe) y verifica rechazo `409` al intentar duplicar DNI o correo.
2. **Agenda y bloqueos (`PB11`, `PB20`, `PB13`):** Programa citas con control de cruces por odontólogo y sillón, filtra la agenda por fecha, gestiona bloqueos de sillón y actualiza estados de cita.
3. **Privacidad (`PB07`):** En **Historial paciente**, confirma `clinical_access = false` (solo filiación y citas). Comprueba `403 Forbidden` en reportes gerenciales y módulos clínicos.

### Escenario 3 — Odontólogo (`odontologo`)
1. **Diagnóstico y plan (`PB05`):** Abre **Diagnóstico y plan**, selecciona a `Lucía Quispe` y registra diagnóstico + plan propuesto (`v1`, estado `propuesto`).
2. **Versionado y decisión (`PB10`, `PB09`):** Abre **Pendientes y versiones**, crea una modificación (`v2` vigente, conservando `v1` como histórica) y registra la decisión del paciente (`aceptado` o `rechazado`) con comentario obligatorio.
3. **Consentimiento informado (`PB08`):** Abre **Consentimiento informado** y verifica/registra constancia con estado, fecha de decisión y observaciones.
4. **Procedimientos y observaciones (`PB06`):** Abre **Procedimientos**, selecciona la atención clínica y el plan, y registra el procedimiento realizado con detalle y observaciones.
5. **Continuidad y alta (`PB12`):** Abre **Continuidad y alta**, programa una siguiente cita (validando cruces y bloqueos) o registra el alta clínica (marcando el plan como `finalizado`).
6. **Historial clínico completo (`PB07`):** Abre **Historial paciente** y confirma acceso completo a historia clínica, atenciones, planes con versiones, consentimientos, procedimientos y citas.

### Escenario 4 — Seguridad y rol `paciente`
* Peticiones sin token JWT o con token expirado reciben `401 Unauthorized`.
* Un token con rol `paciente` recibe `403 Forbidden` en todos los endpoints protegidos y no accede al dashboard web.

---

## 3. Checklist de validación (`PB00`–`PB20`)

- [x] **F1 (`PB02`, `PB03`):** Búsqueda por DNI de 8 dígitos y registro sin duplicados.
- [x] **F2 (`PB05`, `PB06`, `PB07`):** Historia clínica, diagnóstico/plan, procedimientos/observaciones e historial filtrado por rol.
- [x] **F3 (`PB08`, `PB09`, `PB10`):** Consentimiento informado (`propuesto`, `aceptado`, `rechazado`), planes pendientes con decisión/comentario y versionado inmutable.
- [x] **F4 (`PB11`, `PB12`, `PB13`, `PB20`):** Agenda con control de cruces y filtro por fecha, bloqueos de sillón, cambio de estado de cita, siguiente cita de continuidad y alta clínica.
- [x] **F5 (`PB14`):** Reportes básicos de control para gerencia (`admin`).
- [x] **F6 (`PB01`, `PB15`):** Usuarios/odontólogos/sillones, JWT + RBAC, baja lógica (`activo`) y auditoría transaccional (`Auditoria_Log`).
- [x] **Documentación y pruebas (`PB00`, `PB17`, `PB18`, `PB19`):** Modelo ER, TO-BE, casos de uso, arquitectura, prototipo navegable y suite automatizada `npm test` al 100 %.
