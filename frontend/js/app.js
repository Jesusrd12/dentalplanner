const API_URL = 'http://localhost:3000/api';
const tokenKey = 'dentalplanner_token';
const legacyUserKey = 'dentalplanner_user';
const loginView = document.querySelector('#login-view');
const dashboardView = document.querySelector('#dashboard-view');
const logoutButton = document.querySelector('#logout-button');
const userRoleBadge = document.querySelector('#user-role-badge');
const patientForm = document.querySelector('#patient-registration-form');
const patientPanel = document.querySelector('#patient-registration-panel');
const patientFormToggle = document.querySelector('#register-patient-toggle');
const patientSearchForm = document.querySelector('#patient-search-form');
const clinicManagementPanel = document.querySelector('#clinic-management-panel');
const clinicManagementToggle = document.querySelector('#manage-clinic-toggle');
const odontologistForm = document.querySelector('#odontologist-form');
const chairForm = document.querySelector('#chair-form');
const blockManagementPanel = document.querySelector('#block-management-panel');
const blockManagementToggle = document.querySelector('#manage-blocks-toggle');
const blockFormPanel = document.querySelector('#block-form-panel');
const blockForm = document.querySelector('#block-form');
const blockChairSelect = document.querySelector('#block-chair');
const appointmentPanel = document.querySelector('#appointment-panel');
const appointmentToggle = document.querySelector('#appointment-toggle');
const appointmentForm = document.querySelector('#appointment-form');
const treatmentPlanPanel = document.querySelector('#treatment-plan-panel');
const treatmentPlanToggle = document.querySelector('#treatment-plan-toggle');
const treatmentPlanForm = document.querySelector('#treatment-plan-form');
const treatmentPlanPatientSelect = document.querySelector('#treatment-plan-patient');
const treatmentPlanAttentionSelect = document.querySelector('#treatment-plan-attention');
const procedurePanel = document.querySelector('#procedure-panel');
const procedureToggle = document.querySelector('#procedure-toggle');
const procedureForm = document.querySelector('#procedure-form');
const procedureAttentionSelect = document.querySelector('#procedure-attention');
const procedurePlanSelect = document.querySelector('#procedure-plan');
const consentPanel = document.querySelector('#consent-panel');
const consentToggle = document.querySelector('#consent-toggle');
const consentForm = document.querySelector('#consent-form');
const consentPlanSelect = document.querySelector('#consent-plan');
const planFollowupPanel = document.querySelector('#plan-followup-panel');
const planFollowupToggle = document.querySelector('#plan-followup-toggle');
const planDecisionForm = document.querySelector('#plan-decision-form');
const decisionPlanSelect = document.querySelector('#decision-plan');
const planVersionForm = document.querySelector('#plan-version-form');
const versionPlanSelect = document.querySelector('#version-plan');
const historyPanel = document.querySelector('#history-panel');
const historyToggle = document.querySelector('#history-toggle');
const historyForm = document.querySelector('#history-form');
const historyPatientSelect = document.querySelector('#history-patient');
const historyClinicalSection = document.querySelector('#history-clinical-section');
const agendaDateFilter = document.querySelector('#agenda-date-filter');
const agendaClearFilter = document.querySelector('#agenda-clear-filter');
const continuityPanel = document.querySelector('#continuity-panel');
const continuityToggle = document.querySelector('#continuity-toggle');
const followUpForm = document.querySelector('#followup-appointment-form');
const followUpPatientSelect = document.querySelector('#followup-patient');
const followUpChairSelect = document.querySelector('#followup-chair');
const dischargeForm = document.querySelector('#discharge-form');
const dischargePatientSelect = document.querySelector('#discharge-patient');
const dischargePlanSelect = document.querySelector('#discharge-plan');
const reportsPanel = document.querySelector('#reports-panel');
const reportsToggle = document.querySelector('#reports-toggle');
const reportsFilterForm = document.querySelector('#reports-filter-form');
const clinicalAttentionPanel = document.querySelector('#clinical-attention-panel');
const clinicalAttentionToggle = document.querySelector('#clinical-attention-toggle');
const clinicalAttentionForm = document.querySelector('#clinical-attention-form');
const attentionPatientSelect = document.querySelector('#attention-patient');
const userForm = document.querySelector('#user-form');
let cachedContinuityPlans = [];
const appointmentStateLabels = [
  ['programada', 'Programada'],
  ['confirmada', 'Confirmada'],
  ['completada', 'Completada'],
  ['cancelada', 'Cancelada'],
  ['no_asistio', 'No asistió']
];
let cachedClinicalAttentions = [];
let cachedProcedureAttentions = [];
let cachedProcedurePlans = [];
const dashboardRoles = ['admin', 'asistente', 'odontologo'];
const patientManagementRoles = ['admin', 'asistente'];
let currentUser = null;

function setAuthenticated(isAuthenticated) {
  loginView.classList.toggle('hidden', isAuthenticated);
  dashboardView.classList.toggle('hidden', !isAuthenticated);
  logoutButton.classList.toggle('hidden', !isAuthenticated);
  if (userRoleBadge) {
    userRoleBadge.classList.toggle('hidden', !isAuthenticated);
    if (!isAuthenticated) {
      userRoleBadge.textContent = '';
      delete userRoleBadge.dataset.role;
    }
  }
}

function openDashboardForUser(user) {
  const loginMessage = document.querySelector('#login-message');
  if (!user || !dashboardRoles.includes(user.role)) {
    signOut();
    showMessage(loginMessage, 'Su rol no tiene acceso a esta vista.', true);
    return false;
  }

  const canManagePatients = patientManagementRoles.includes(user.role);
  patientFormToggle.classList.toggle('hidden', !canManagePatients);
  patientPanel.classList.add('hidden');
  patientFormToggle.setAttribute('aria-expanded', 'false');
  const canManageClinic = user.role === 'admin';
  clinicManagementToggle.classList.toggle('hidden', !canManageClinic);
  clinicManagementPanel.classList.add('hidden');
  clinicManagementToggle.setAttribute('aria-expanded', 'false');
  currentUser = user;
  blockManagementToggle.classList.toggle('hidden', !dashboardRoles.includes(user.role));
  blockManagementPanel.classList.add('hidden');
  blockManagementToggle.setAttribute('aria-expanded', 'false');
  blockFormPanel.classList.toggle('hidden', user.role === 'odontologo');
  const canScheduleAppointments = patientManagementRoles.includes(user.role);
  appointmentToggle.classList.toggle('hidden', !canScheduleAppointments);
  appointmentPanel.classList.add('hidden');
  appointmentToggle.setAttribute('aria-expanded', 'false');
  const canManageTreatmentPlans = user.role === 'odontologo';
  clinicalAttentionToggle.classList.toggle('hidden', !canManageTreatmentPlans);
  clinicalAttentionPanel.classList.add('hidden');
  clinicalAttentionToggle.setAttribute('aria-expanded', 'false');
  treatmentPlanToggle.classList.toggle('hidden', !canManageTreatmentPlans);
  treatmentPlanPanel.classList.add('hidden');
  treatmentPlanToggle.setAttribute('aria-expanded', 'false');
  procedureToggle.classList.toggle('hidden', !canManageTreatmentPlans);
  procedurePanel.classList.add('hidden');
  procedureToggle.setAttribute('aria-expanded', 'false');
  consentToggle.classList.toggle('hidden', !canManageTreatmentPlans);
  consentPanel.classList.add('hidden');
  consentToggle.setAttribute('aria-expanded', 'false');
  planFollowupToggle.classList.toggle('hidden', !canManageTreatmentPlans);
  planFollowupPanel.classList.add('hidden');
  planFollowupToggle.setAttribute('aria-expanded', 'false');
  historyToggle.classList.toggle('hidden', !dashboardRoles.includes(user.role));
  historyPanel.classList.add('hidden');
  historyToggle.setAttribute('aria-expanded', 'false');
  historyClinicalSection.classList.add('hidden');
  continuityToggle.classList.toggle('hidden', !canManageTreatmentPlans);
  continuityPanel.classList.add('hidden');
  continuityToggle.setAttribute('aria-expanded', 'false');
  reportsToggle.classList.toggle('hidden', !canManageClinic);
  reportsPanel.classList.add('hidden');
  reportsToggle.setAttribute('aria-expanded', 'false');
  document.querySelector('#welcome-message').textContent = `Sesión iniciada: ${user.nombre}`;
  if (userRoleBadge) {
    const roleNames = {
      admin: 'Administrador',
      asistente: 'Admisión',
      odontologo: 'Odontólogo'
    };
    userRoleBadge.textContent = roleNames[user.role] || user.role;
    userRoleBadge.dataset.role = user.role;
  }
  setAuthenticated(true);
  return true;
}

async function request(path, options) {
  const token = localStorage.getItem(tokenKey);
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options && options.headers ? options.headers : {})
    }
  });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401) signOut();
    throw new Error(data.error || 'No se pudo completar la solicitud.');
  }
  return data;
}

function showMessage(element, text, isError) {
  const cleanText = text ? String(text).trim() : '';
  element.textContent = cleanText;
  element.classList.toggle('error', Boolean(isError) && Boolean(cleanText));
  element.classList.toggle('is-visible', Boolean(cleanText));
  element.classList.toggle(
    'is-success',
    Boolean(cleanText) && !isError && !cleanText.endsWith('...')
  );
}

async function loadAppointments() {
  const message = document.querySelector('#dashboard-message');
  const body = document.querySelector('#appointments-body');
  const selectedDate = agendaDateFilter ? agendaDateFilter.value.trim() : '';
  body.replaceChildren();
  showMessage(message, 'Cargando agenda...', false);

  try {
    const query = selectedDate ? `?fecha=${encodeURIComponent(selectedDate)}` : '';
    const appointments = await request(`/appointments${query}`);
    const visibleAppointments = selectedDate
      ? appointments
      : appointments.filter((appointment) => new Date(appointment.inicio) >= new Date());
    if (!visibleAppointments.length) {
      showMessage(
        message,
        selectedDate
          ? `No hay citas registradas para la fecha ${selectedDate}.`
          : 'No hay citas próximas registradas.',
        false
      );
      return;
    }

    const canChangeAppointmentStatus = currentUser
      && patientManagementRoles.includes(currentUser.role);
    visibleAppointments.forEach((appointment) => {
      const row = document.createElement('tr');
      [
        new Date(appointment.inicio).toLocaleString('es'),
        appointment.paciente,
        appointment.odontologo,
        appointment.consultorio
      ].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      const statusCell = document.createElement('td');
      if (canChangeAppointmentStatus) {
        const select = document.createElement('select');
        select.dataset.appointmentId = appointment.id;
        select.setAttribute('aria-label', `Estado de cita ${appointment.id}`);
        appointmentStateLabels.forEach(([value, label]) => {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = label;
          if (appointment.estado === value) option.selected = true;
          select.append(option);
        });
        statusCell.append(select);
      } else {
        const match = appointmentStateLabels.find(([value]) => value === appointment.estado);
        statusCell.textContent = match ? match[1] : appointment.estado;
      }
      row.append(statusCell);
      body.append(row);
    });
    showMessage(message, '', false);
  } catch (error) {
    showMessage(message, error.message, true);
  }
}

async function loadClinicManagement() {
  const odontologistsBody = document.querySelector('#odontologists-body');
  const chairsBody = document.querySelector('#chairs-body');
  const usersBody = document.querySelector('#users-body');
  const auditBody = document.querySelector('#audit-logs-body');
  odontologistsBody.replaceChildren();
  chairsBody.replaceChildren();
  usersBody.replaceChildren();
  auditBody.replaceChildren();

  try {
    const [odontologists, chairs, users, auditLogs] = await Promise.all([
      request('/odontologists'),
      request('/chairs'),
      request('/users'),
      request('/users/audit')
    ]);

    odontologists.forEach((odontologist) => {
      const row = document.createElement('tr');
      [
        `${odontologist.nombres} ${odontologist.apellidos}`,
        odontologist.registro_profesional,
        odontologist.especialidad || '—',
        odontologist.email
      ].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      odontologistsBody.append(row);
    });

    chairs.forEach((chair) => {
      const row = document.createElement('tr');
      [chair.codigo, chair.nombre, chair.descripcion || '—', chair.activo ? 'Activo' : 'Inactivo']
        .forEach((value) => {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.append(cell);
        });
      const actionCell = document.createElement('td');
      const button = document.createElement('button');
      button.className = 'button button-quiet';
      button.type = 'button';
      button.textContent = chair.activo ? 'Desactivar' : 'Activar';
      button.dataset.chairId = chair.id;
      button.dataset.nextActive = String(!chair.activo);
      actionCell.append(button);
      row.append(actionCell);
      chairsBody.append(row);
    });

    users.forEach((user) => {
      const row = document.createElement('tr');
      [
        `${user.nombres} ${user.apellidos}`,
        user.email,
        user.rol,
        Number(user.activo) === 1 ? 'Activo' : 'Inactivo'
      ].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      const actionCell = document.createElement('td');
      if (!currentUser || String(user.id) !== String(currentUser.id)) {
        const button = document.createElement('button');
        button.className = 'button button-quiet';
        button.type = 'button';
        button.textContent = Number(user.activo) === 1 ? 'Desactivar' : 'Activar';
        button.dataset.userId = user.id;
        button.dataset.nextActive = String(Number(user.activo) !== 1);
        actionCell.append(button);
      }
      row.append(actionCell);
      usersBody.append(row);
    });

    auditLogs.forEach((log) => {
      const row = document.createElement('tr');
      [
        formatBlockDateTime(log.creado_en),
        log.usuario || log.usuario_email || 'Sistema',
        log.accion,
        log.entidad,
        log.entidad_id != null ? String(log.entidad_id) : '—'
      ].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      auditBody.append(row);
    });
  } catch (error) {
    showMessage(document.querySelector('#dashboard-message'), error.message, true);
  }
}

function formatBlockDateTime(value) {
  return String(value).replace('T', ' ').slice(0, 16);
}

async function loadBlockManagement() {
  const body = document.querySelector('#blocks-body');
  const listMessage = document.querySelector('#block-list-message');
  body.replaceChildren();
  showMessage(listMessage, 'Cargando bloqueos...', false);

  try {
    const blocks = await request('/blocks');
    if (!blockFormPanel.classList.contains('hidden')) {
      const chairs = await request('/chairs');
      const activeChairs = chairs.filter((chair) => Number(chair.activo) === 1);
      blockChairSelect.replaceChildren();

      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.disabled = true;
      placeholder.selected = true;
      placeholder.textContent = activeChairs.length
        ? 'Selecciona un sillón'
        : 'No hay sillones activos';
      blockChairSelect.append(placeholder);

      activeChairs.forEach((chair) => {
        const option = document.createElement('option');
        option.value = chair.id;
        option.textContent = `${chair.codigo} — ${chair.nombre}`;
        blockChairSelect.append(option);
      });
      blockForm.querySelector('button[type="submit"]').disabled = activeChairs.length === 0;
    }

    if (!blocks.length) {
      showMessage(listMessage, 'No hay bloqueos registrados.', false);
      return;
    }

    const canManageBlocks = currentUser
      && ['admin', 'asistente'].includes(currentUser.role);
    blocks.forEach((block) => {
      const row = document.createElement('tr');
      [
        `${block.consultorio_codigo} — ${block.consultorio}`,
        formatBlockDateTime(block.inicio),
        formatBlockDateTime(block.fin),
        block.motivo,
        Number(block.activo) === 1 ? 'Activo' : 'Inactivo'
      ].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      const actionCell = document.createElement('td');
      if (canManageBlocks && Number(block.activo) === 1) {
        const button = document.createElement('button');
        button.className = 'button button-quiet';
        button.type = 'button';
        button.textContent = 'Desactivar';
        button.dataset.blockId = block.id;
        actionCell.append(button);
      }
      row.append(actionCell);
      body.append(row);
    });
    showMessage(listMessage, '', false);
  } catch (error) {
    showMessage(listMessage, error.message, true);
  }
}

function populateSelect(select, placeholderText, items, labelForItem) {
  select.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.disabled = true;
  placeholder.selected = true;
  placeholder.textContent = items.length ? placeholderText : 'No hay opciones activas';
  select.append(placeholder);

  items.forEach((item) => {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = labelForItem(item);
    select.append(option);
  });
}

async function loadAppointmentOptions() {
  const selects = [
    document.querySelector('#appointment-patient'),
    document.querySelector('#appointment-odontologist'),
    document.querySelector('#appointment-chair')
  ];
  try {
    const [patients, odontologists, chairs] = await Promise.all([
      request('/patients'),
      request('/odontologists'),
      request('/chairs')
    ]);
    const activeChairs = chairs.filter((chair) => Number(chair.activo) === 1);
    populateSelect(
      selects[0],
      'Selecciona un paciente',
      patients,
      (patient) => `${patient.dni} — ${patient.nombres} ${patient.apellidos}`
    );
    populateSelect(
      selects[1],
      'Selecciona un odontólogo',
      odontologists,
      (odontologist) => `${odontologist.nombres} ${odontologist.apellidos}`
    );
    populateSelect(
      selects[2],
      'Selecciona un sillón',
      activeChairs,
      (chair) => `${chair.codigo} — ${chair.nombre}`
    );
    appointmentForm.querySelector('button[type="submit"]').disabled = !(
      patients.length && odontologists.length && activeChairs.length
    );
  } catch (error) {
    showMessage(document.querySelector('#appointment-message'), error.message, true);
  }
}

function populateTreatmentPlanAttentions(patientId) {
  treatmentPlanAttentionSelect.replaceChildren();
  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.textContent = 'Crear atención automáticamente';
  treatmentPlanAttentionSelect.append(defaultOption);

  const numericPatientId = Number(patientId);
  const filtered = numericPatientId
    ? cachedClinicalAttentions.filter((item) => Number(item.paciente_id) === numericPatientId)
    : [];

  filtered.forEach((attention) => {
    const option = document.createElement('option');
    option.value = attention.id;
    const dateLabel = formatBlockDateTime(attention.fecha_atencion);
    const reason = attention.motivo_consulta ? ` — ${attention.motivo_consulta}` : '';
    option.textContent = `#${attention.id} (${dateLabel})${reason}`;
    treatmentPlanAttentionSelect.append(option);
  });
}

async function loadTreatmentPlans() {
  const listMessage = document.querySelector('#treatment-plan-list-message');
  const body = document.querySelector('#treatment-plans-body');
  body.replaceChildren();
  showMessage(listMessage, 'Cargando planes de tratamiento...', false);

  try {
    const [options, plans] = await Promise.all([
      request('/treatment-plans/options'),
      request('/treatment-plans')
    ]);

    const selectedPatient = treatmentPlanPatientSelect.value;
    cachedClinicalAttentions = options.attentions || [];
    populateSelect(
      treatmentPlanPatientSelect,
      'Selecciona un paciente',
      options.patients || [],
      (patient) => `${patient.dni} — ${patient.nombres} ${patient.apellidos}`
    );
    if (selectedPatient
      && Array.from(treatmentPlanPatientSelect.options).some((opt) => opt.value === selectedPatient)) {
      treatmentPlanPatientSelect.value = selectedPatient;
    }
    populateTreatmentPlanAttentions(treatmentPlanPatientSelect.value);
    treatmentPlanForm.querySelector('button[type="submit"]').disabled = !(options.patients || []).length;

    if (!plans.length) {
      showMessage(listMessage, 'No hay planes de tratamiento registrados.', false);
      return;
    }

    plans.forEach((plan) => {
      const row = document.createElement('tr');
      [
        formatBlockDateTime(plan.creado_en),
        `${plan.paciente_dni} — ${plan.paciente}`,
        plan.diagnostico,
        plan.plan_propuesto,
        plan.estado,
        `v${plan.version}`
      ].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      body.append(row);
    });
    showMessage(listMessage, '', false);
  } catch (error) {
    showMessage(listMessage, error.message, true);
  }
}

function populateProcedurePlans(attentionId) {
  procedurePlanSelect.replaceChildren();
  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.textContent = 'Sin plan asociado';
  procedurePlanSelect.append(defaultOption);

  const attention = cachedProcedureAttentions.find((item) => Number(item.id) === Number(attentionId));
  if (!attention) return;

  const matchingPlans = cachedProcedurePlans.filter(
    (plan) => Number(plan.paciente_id) === Number(attention.paciente_id)
  );
  matchingPlans.forEach((plan) => {
    const option = document.createElement('option');
    option.value = plan.id;
    const summary = String(plan.diagnostico || '').slice(0, 60);
    option.textContent = `#${plan.id} (v${plan.version}, ${plan.estado}) — ${summary}`;
    procedurePlanSelect.append(option);
  });
}

async function loadProcedures() {
  const listMessage = document.querySelector('#procedure-list-message');
  const body = document.querySelector('#procedures-body');
  body.replaceChildren();
  showMessage(listMessage, 'Cargando procedimientos...', false);

  try {
    const [options, procedures] = await Promise.all([
      request('/procedures/options'),
      request('/procedures')
    ]);

    const selectedAttention = procedureAttentionSelect.value;
    cachedProcedureAttentions = options.attentions || [];
    cachedProcedurePlans = options.plans || [];
    populateSelect(
      procedureAttentionSelect,
      'Selecciona una atención clínica',
      cachedProcedureAttentions,
      (attention) => `#${attention.id} — ${attention.paciente_dni} ${attention.paciente} (${formatBlockDateTime(attention.fecha_atencion)})`
    );
    if (selectedAttention
      && Array.from(procedureAttentionSelect.options).some((opt) => opt.value === selectedAttention)) {
      procedureAttentionSelect.value = selectedAttention;
    }
    populateProcedurePlans(procedureAttentionSelect.value);
    procedureForm.querySelector('button[type="submit"]').disabled = !cachedProcedureAttentions.length;

    if (!procedures.length) {
      showMessage(listMessage, 'No hay procedimientos registrados.', false);
      return;
    }

    procedures.forEach((item) => {
      const row = document.createElement('tr');
      [
        formatBlockDateTime(item.fecha_procedimiento),
        `${item.paciente_dni} — ${item.paciente}`,
        `#${item.atencion_clinica_id}`,
        item.procedimiento,
        item.observaciones || item.detalle || '—'
      ].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      body.append(row);
    });
    showMessage(listMessage, '', false);
  } catch (error) {
    showMessage(listMessage, error.message, true);
  }
}

async function loadConsents() {
  const listMessage = document.querySelector('#consent-list-message');
  const body = document.querySelector('#consents-body');
  body.replaceChildren();
  showMessage(listMessage, 'Cargando consentimientos...', false);

  try {
    const [options, consents] = await Promise.all([
      request('/consents/options'),
      request('/consents')
    ]);

    const plans = options.plans || [];
    const selectedPlan = consentPlanSelect.value;
    populateSelect(
      consentPlanSelect,
      'Selecciona un plan de tratamiento',
      plans,
      (plan) => {
        const summary = String(plan.diagnostico || '').slice(0, 50);
        return `#${plan.id} — ${plan.paciente_dni} ${plan.paciente} (v${plan.version}, ${plan.estado}): ${summary}`;
      }
    );
    if (selectedPlan
      && Array.from(consentPlanSelect.options).some((opt) => opt.value === selectedPlan)) {
      consentPlanSelect.value = selectedPlan;
    }
    consentForm.querySelector('button[type="submit"]').disabled = !plans.length;

    if (!consents.length) {
      showMessage(listMessage, 'No hay consentimientos registrados.', false);
      return;
    }

    consents.forEach((item) => {
      const row = document.createElement('tr');
      const displayDate = item.fecha_decision
        ? formatBlockDateTime(item.fecha_decision)
        : formatBlockDateTime(item.creado_en);
      [
        displayDate,
        `${item.paciente_dni} — ${item.paciente}`,
        `#${item.plan_tratamiento_id} (v${item.version}) — ${item.diagnostico}`,
        item.estado,
        item.observaciones || '—'
      ].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      body.append(row);
    });
    showMessage(listMessage, '', false);
  } catch (error) {
    showMessage(listMessage, error.message, true);
  }
}

async function loadPlanVersions(planId) {
  const body = document.querySelector('#plan-versions-body');
  const message = document.querySelector('#plan-versions-message');
  body.replaceChildren();
  if (!planId) {
    showMessage(message, 'Selecciona un plan para ver su historial de versiones.', false);
    return;
  }

  showMessage(message, 'Cargando versiones...', false);
  try {
    const versions = await request(`/treatment-plans/${encodeURIComponent(planId)}/versions`);
    if (!versions.length) {
      showMessage(message, 'No hay versiones registradas para este plan.', false);
      return;
    }

    versions.forEach((item) => {
      const row = document.createElement('tr');
      [
        `v${item.version}`,
        Number(item.es_actual) === 1 ? 'Vigente' : 'Histórica',
        formatBlockDateTime(item.creado_en),
        item.diagnostico,
        item.plan_propuesto,
        item.estado
      ].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      body.append(row);
    });
    showMessage(message, '', false);
  } catch (error) {
    showMessage(message, error.message, true);
  }
}

async function loadPlanFollowup() {
  const pendingBody = document.querySelector('#pending-plans-body');
  const pendingMessage = document.querySelector('#pending-plans-message');
  pendingBody.replaceChildren();
  showMessage(pendingMessage, 'Cargando planes pendientes...', false);

  try {
    const [pendingPlans, allPlans] = await Promise.all([
      request('/treatment-plans/pending'),
      request('/treatment-plans')
    ]);

    const currentPlans = allPlans.filter((plan) => Number(plan.es_actual) !== 0);
    populateSelect(
      decisionPlanSelect,
      'Selecciona un plan pendiente',
      pendingPlans,
      (plan) => `#${plan.id} (v${plan.version}) — ${plan.paciente_dni} ${plan.paciente}: ${String(plan.diagnostico || '').slice(0, 45)}`
    );
    planDecisionForm.querySelector('button[type="submit"]').disabled = !pendingPlans.length;

    const selectedVersionPlan = versionPlanSelect.value;
    populateSelect(
      versionPlanSelect,
      'Selecciona un plan vigente',
      currentPlans,
      (plan) => `#${plan.id} (v${plan.version}, ${plan.estado}) — ${plan.paciente_dni} ${plan.paciente}`
    );
    if (selectedVersionPlan
      && Array.from(versionPlanSelect.options).some((opt) => opt.value === selectedVersionPlan)) {
      versionPlanSelect.value = selectedVersionPlan;
    }
    planVersionForm.querySelector('button[type="submit"]').disabled = !currentPlans.length;

    if (!pendingPlans.length) {
      showMessage(pendingMessage, 'No hay planes pendientes de aceptación.', false);
    } else {
      pendingPlans.forEach((plan) => {
        const row = document.createElement('tr');
        [
          formatBlockDateTime(plan.creado_en),
          `${plan.paciente_dni} — ${plan.paciente}`,
          plan.diagnostico,
          plan.plan_propuesto,
          `v${plan.version}`
        ].forEach((value) => {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.append(cell);
        });
        pendingBody.append(row);
      });
      showMessage(pendingMessage, '', false);
    }

    await loadPlanVersions(versionPlanSelect.value);
  } catch (error) {
    showMessage(pendingMessage, error.message, true);
  }
}

async function loadHistoryPatients() {
  const message = document.querySelector('#history-message');
  try {
    const patients = await request('/history/patients');
    populateSelect(
      historyPatientSelect,
      'Selecciona un paciente',
      patients,
      (patient) => `${patient.dni} — ${patient.nombres} ${patient.apellidos}`
    );
    historyForm.querySelector('button[type="submit"]').disabled = !patients.length;
  } catch (error) {
    showMessage(message, error.message, true);
  }
}

function renderSimpleRows(tbodySelector, rows) {
  const body = document.querySelector(tbodySelector);
  body.replaceChildren();
  rows.forEach((values) => {
    const row = document.createElement('tr');
    values.forEach((value) => {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    });
    body.append(row);
  });
}

async function loadPatientHistory(pacienteId) {
  const message = document.querySelector('#history-message');
  const notice = document.querySelector('#history-role-notice');
  const summary = document.querySelector('#history-patient-summary');
  showMessage(message, 'Consultando historial...', false);

  try {
    const data = await request(`/history/patient/${encodeURIComponent(pacienteId)}`);
    notice.textContent = data.notice || '';
    const p = data.patient;
    let summaryText = `Paciente: ${p.nombres} ${p.apellidos} | DNI: ${p.dni} | Correo: ${p.email || '—'}`;
    if (data.summary) {
      summaryText += ` | Atenciones: ${data.summary.total_atenciones} | Planes: ${data.summary.total_planes} (pendientes: ${data.summary.planes_pendientes}) | Procedimientos: ${data.summary.total_procedimientos}`;
    } else if (data.clinical_record && data.clinical_record.numero_historia) {
      summaryText += ` | Historia clínica: ${data.clinical_record.numero_historia}`;
    }
    summary.textContent = summaryText;

    renderSimpleRows(
      '#history-appointments-body',
      (data.appointments || []).map((c) => [
        formatBlockDateTime(c.inicio),
        c.odontologo,
        c.consultorio,
        c.estado,
        c.motivo || '—'
      ])
    );

    const hasClinical = Boolean(data.clinical_access);
    historyClinicalSection.classList.toggle('hidden', !hasClinical);
    if (hasClinical) {
      renderSimpleRows(
        '#history-attentions-body',
        (data.attentions || []).map((a) => [
          formatBlockDateTime(a.fecha_atencion),
          a.odontologo,
          a.motivo_consulta || '—',
          a.anamnesis,
          a.examen_bucal
        ])
      );
      renderSimpleRows(
        '#history-plans-body',
        (data.treatment_plans || []).map((pt) => [
          formatBlockDateTime(pt.creado_en),
          `v${pt.version}`,
          Number(pt.es_actual) === 1 ? 'Vigente' : 'Histórica',
          pt.diagnostico,
          pt.plan_propuesto,
          pt.estado
        ])
      );
      renderSimpleRows(
        '#history-consents-body',
        (data.consents || []).map((ci) => [
          formatBlockDateTime(ci.fecha_decision || ci.creado_en),
          `#${ci.plan_tratamiento_id} (v${ci.version})`,
          ci.estado,
          ci.observaciones || '—'
        ])
      );
      renderSimpleRows(
        '#history-procedures-body',
        (data.procedures || []).map((pc) => [
          formatBlockDateTime(pc.fecha_procedimiento),
          pc.odontologo,
          pc.procedimiento,
          pc.observaciones || pc.detalle || '—'
        ])
      );
    }

    showMessage(message, 'Historial cargado correctamente.', false);
  } catch (error) {
    showMessage(message, error.message, true);
  }
}

function populateDischargePlans(patientId) {
  dischargePlanSelect.replaceChildren();
  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.textContent = 'Sin plan asociado';
  dischargePlanSelect.append(defaultOption);

  const numericId = Number(patientId);
  if (!numericId) return;
  cachedContinuityPlans
    .filter((plan) => Number(plan.paciente_id) === numericId)
    .forEach((plan) => {
      const option = document.createElement('option');
      option.value = plan.id;
      option.textContent = `#${plan.id} (v${plan.version}, ${plan.estado}) — ${String(plan.diagnostico || '').slice(0, 45)}`;
      dischargePlanSelect.append(option);
    });
}

async function loadContinuityData() {
  const listMessage = document.querySelector('#discharges-list-message');
  const body = document.querySelector('#discharges-body');
  body.replaceChildren();
  showMessage(listMessage, 'Cargando datos de continuidad...', false);

  try {
    const data = await request('/continuity/options');
    const patients = data.patients || [];
    const chairs = data.chairs || [];
    cachedContinuityPlans = data.plans || [];

    populateSelect(
      followUpPatientSelect,
      'Selecciona un paciente',
      patients,
      (p) => `${p.dni} — ${p.nombres} ${p.apellidos}`
    );
    populateSelect(
      followUpChairSelect,
      'Selecciona un sillón',
      chairs,
      (c) => `${c.codigo} — ${c.nombre}`
    );
    populateSelect(
      dischargePatientSelect,
      'Selecciona un paciente',
      patients,
      (p) => `${p.dni} — ${p.nombres} ${p.apellidos}`
    );
    populateDischargePlans(dischargePatientSelect.value);
    followUpForm.querySelector('button[type="submit"]').disabled = !(patients.length && chairs.length);
    dischargeForm.querySelector('button[type="submit"]').disabled = !patients.length;

    const discharges = data.discharges || [];
    if (!discharges.length) {
      showMessage(listMessage, 'No hay altas clínicas registradas.', false);
      return;
    }

    renderSimpleRows(
      '#discharges-body',
      discharges.map((item) => [
        formatBlockDateTime(item.fecha_alta),
        `${item.paciente_dni} — ${item.paciente}`,
        item.motivo_alta,
        item.observaciones || '—'
      ])
    );
    showMessage(listMessage, '', false);
  } catch (error) {
    showMessage(listMessage, error.message, true);
  }
}

async function loadControlReports() {
  const message = document.querySelector('#reports-message');
  const desde = document.querySelector('#report-from').value.trim();
  const hasta = document.querySelector('#report-to').value.trim();
  const params = new URLSearchParams();
  if (desde) params.set('desde', desde);
  if (hasta) params.set('hasta', hasta);
  const query = params.toString() ? `?${params.toString()}` : '';

  showMessage(message, 'Generando reportes...', false);
  try {
    const data = await request(`/reports${query}`);
    renderSimpleRows(
      '#report-attentions-body',
      (data.atenciones_por_periodo || []).map((row) => [String(row.periodo).slice(0, 10), String(row.total)])
    );
    renderSimpleRows(
      '#report-plans-body',
      (data.planes_por_estado || []).map((row) => [row.estado, String(row.total)])
    );
    renderSimpleRows(
      '#report-treatments-body',
      (data.tratamientos_mas_frecuentes || []).map((row) => [row.procedimiento, String(row.total)])
    );
    renderSimpleRows(
      '#report-appointments-body',
      (data.citas_por_estado || []).map((row) => [row.estado, String(row.total)])
    );
    showMessage(message, 'Reportes actualizados.', false);
  } catch (error) {
    showMessage(message, error.message, true);
  }
}

async function loadClinicalAttentions() {
  const listMessage = document.querySelector('#clinical-attention-list-message');
  const body = document.querySelector('#clinical-attentions-body');
  body.replaceChildren();
  showMessage(listMessage, 'Cargando evaluaciones clínicas...', false);

  try {
    const [options, attentions] = await Promise.all([
      request('/clinical-attentions/options'),
      request('/clinical-attentions')
    ]);

    const patients = options.patients || [];
    const selectedPatient = attentionPatientSelect.value;
    populateSelect(
      attentionPatientSelect,
      'Selecciona un paciente',
      patients,
      (p) => `${p.dni} — ${p.nombres} ${p.apellidos}${p.numero_historia ? ` (${p.numero_historia})` : ''}`
    );
    if (selectedPatient
      && Array.from(attentionPatientSelect.options).some((opt) => opt.value === selectedPatient)) {
      attentionPatientSelect.value = selectedPatient;
    }
    clinicalAttentionForm.querySelector('button[type="submit"]').disabled = !patients.length;

    if (!attentions.length) {
      showMessage(listMessage, 'No hay evaluaciones clínicas registradas.', false);
      return;
    }

    renderSimpleRows(
      '#clinical-attentions-body',
      attentions.map((item) => [
        formatBlockDateTime(item.fecha_atencion),
        `${item.paciente_dni} — ${item.paciente}`,
        item.numero_historia || '—',
        item.anamnesis,
        item.examen_bucal,
        item.alergias || '—'
      ])
    );
    showMessage(listMessage, '', false);
  } catch (error) {
    showMessage(listMessage, error.message, true);
  }
}

async function loadDashboardData(user) {
  await loadAppointments();
  if (user.role === 'admin') {
    await loadClinicManagement();
  }
}

function signOut() {
  localStorage.removeItem(tokenKey);
  localStorage.removeItem(legacyUserKey);
  setAuthenticated(false);
}

document.querySelector('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const message = document.querySelector('#login-message');
  showMessage(message, 'Ingresando...', false);
  try {
    const data = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: form.get('email'),
        password: form.get('password')
      })
    });
    localStorage.setItem(tokenKey, data.token);
    if (!openDashboardForUser(data.user)) return;
    await loadDashboardData(data.user);
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

logoutButton.addEventListener('click', signOut);
document.querySelector('#refresh-button').addEventListener('click', loadAppointments);
agendaDateFilter.addEventListener('change', loadAppointments);
agendaClearFilter.addEventListener('click', () => {
  agendaDateFilter.value = '';
  loadAppointments();
});
clinicManagementToggle.addEventListener('click', () => {
  const isHidden = clinicManagementPanel.classList.toggle('hidden');
  clinicManagementToggle.setAttribute('aria-expanded', String(!isHidden));
  if (!isHidden) loadClinicManagement();
});
blockManagementToggle.addEventListener('click', () => {
  const isHidden = blockManagementPanel.classList.toggle('hidden');
  blockManagementToggle.setAttribute('aria-expanded', String(!isHidden));
  if (!isHidden) loadBlockManagement();
});
appointmentToggle.addEventListener('click', () => {
  const isHidden = appointmentPanel.classList.toggle('hidden');
  appointmentToggle.setAttribute('aria-expanded', String(!isHidden));
  if (!isHidden) loadAppointmentOptions();
});
treatmentPlanToggle.addEventListener('click', () => {
  const isHidden = treatmentPlanPanel.classList.toggle('hidden');
  treatmentPlanToggle.setAttribute('aria-expanded', String(!isHidden));
  if (!isHidden) loadTreatmentPlans();
});
clinicalAttentionToggle.addEventListener('click', () => {
  const isHidden = clinicalAttentionPanel.classList.toggle('hidden');
  clinicalAttentionToggle.setAttribute('aria-expanded', String(!isHidden));
  if (!isHidden) loadClinicalAttentions();
});
treatmentPlanPatientSelect.addEventListener('change', () => {
  populateTreatmentPlanAttentions(treatmentPlanPatientSelect.value);
});
procedureToggle.addEventListener('click', () => {
  const isHidden = procedurePanel.classList.toggle('hidden');
  procedureToggle.setAttribute('aria-expanded', String(!isHidden));
  if (!isHidden) loadProcedures();
});
procedureAttentionSelect.addEventListener('change', () => {
  populateProcedurePlans(procedureAttentionSelect.value);
});
consentToggle.addEventListener('click', () => {
  const isHidden = consentPanel.classList.toggle('hidden');
  consentToggle.setAttribute('aria-expanded', String(!isHidden));
  if (!isHidden) loadConsents();
});
planFollowupToggle.addEventListener('click', () => {
  const isHidden = planFollowupPanel.classList.toggle('hidden');
  planFollowupToggle.setAttribute('aria-expanded', String(!isHidden));
  if (!isHidden) loadPlanFollowup();
});
versionPlanSelect.addEventListener('change', () => {
  loadPlanVersions(versionPlanSelect.value);
});
historyToggle.addEventListener('click', () => {
  const isHidden = historyPanel.classList.toggle('hidden');
  historyToggle.setAttribute('aria-expanded', String(!isHidden));
  if (!isHidden) loadHistoryPatients();
});
continuityToggle.addEventListener('click', () => {
  const isHidden = continuityPanel.classList.toggle('hidden');
  continuityToggle.setAttribute('aria-expanded', String(!isHidden));
  if (!isHidden) loadContinuityData();
});
dischargePatientSelect.addEventListener('change', () => {
  populateDischargePlans(dischargePatientSelect.value);
});
reportsToggle.addEventListener('click', () => {
  const isHidden = reportsPanel.classList.toggle('hidden');
  reportsToggle.setAttribute('aria-expanded', String(!isHidden));
  if (!isHidden) loadControlReports();
});
document.querySelector('#appointments-body').addEventListener('change', async (event) => {
  const select = event.target.closest('select[data-appointment-id]');
  if (!select) return;
  const message = document.querySelector('#dashboard-message');
  showMessage(message, 'Actualizando estado de cita...', false);
  try {
    await request(`/appointments/${encodeURIComponent(select.dataset.appointmentId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ estado: select.value })
    });
    showMessage(message, 'Estado de cita actualizado.', false);
  } catch (error) {
    showMessage(message, error.message, true);
    await loadAppointments();
  }
});
patientFormToggle.addEventListener('click', () => {
  const isHidden = patientPanel.classList.toggle('hidden');
  patientFormToggle.setAttribute('aria-expanded', String(!isHidden));
  if (!isHidden) document.querySelector('#patient-dni').focus();
});

patientSearchForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#patient-search-message');
  const form = new FormData(patientSearchForm);
  const dni = String(form.get('dni') || '').trim();
  showMessage(message, 'Buscando paciente...', false);

  try {
    const patient = await request(`/pacientes/dni/${encodeURIComponent(dni)}`);
    const fullName = `${patient.nombres} ${patient.apellidos}`;
    showMessage(
      message,
      `Paciente encontrado: ${fullName}. DNI: ${patient.dni}. Correo: ${patient.email}.`,
      false
    );
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

patientForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#patient-message');
  const patient = Object.fromEntries(new FormData(patientForm).entries());
  showMessage(message, 'Guardando paciente...', false);

  try {
    await request('/patients', {
      method: 'POST',
      body: JSON.stringify(patient)
    });
    patientForm.reset();
    showMessage(message, 'Paciente registrado correctamente.', false);
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

appointmentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#appointment-message');
  const appointment = Object.fromEntries(new FormData(appointmentForm).entries());
  appointment.paciente_id = Number(appointment.paciente_id);
  appointment.odontologo_id = Number(appointment.odontologo_id);
  appointment.consultorio_id = Number(appointment.consultorio_id);
  showMessage(message, 'Guardando cita...', false);

  try {
    await request('/appointments', {
      method: 'POST',
      body: JSON.stringify(appointment)
    });
    appointmentForm.reset();
    showMessage(message, 'Cita agendada correctamente.', false);
    await loadAppointments();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

treatmentPlanForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#treatment-plan-message');
  const formData = new FormData(treatmentPlanForm);
  const payload = {
    paciente_id: Number(formData.get('paciente_id')),
    diagnostico: String(formData.get('diagnostico') || '').trim(),
    plan_propuesto: String(formData.get('plan_propuesto') || '').trim(),
    observaciones: String(formData.get('observaciones') || '').trim()
  };
  const attentionId = String(formData.get('atencion_clinica_id') || '').trim();
  if (attentionId) payload.atencion_clinica_id = Number(attentionId);

  showMessage(message, 'Guardando diagnóstico y plan...', false);
  try {
    await request('/treatment-plans', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    treatmentPlanForm.reset();
    showMessage(message, 'Diagnóstico y plan de tratamiento registrados.', false);
    await loadTreatmentPlans();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

procedureForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#procedure-message');
  const formData = new FormData(procedureForm);
  const payload = {
    atencion_clinica_id: Number(formData.get('atencion_clinica_id')),
    procedimiento: String(formData.get('procedimiento') || '').trim(),
    detalle: String(formData.get('detalle') || '').trim(),
    observaciones: String(formData.get('observaciones') || '').trim()
  };
  const planId = String(formData.get('plan_tratamiento_id') || '').trim();
  if (planId) payload.plan_tratamiento_id = Number(planId);
  const fecha = String(formData.get('fecha_procedimiento') || '').trim();
  if (fecha) payload.fecha_procedimiento = fecha;

  showMessage(message, 'Guardando procedimiento...', false);
  try {
    await request('/procedures', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    procedureForm.reset();
    showMessage(message, 'Procedimiento clínico y observaciones registrados.', false);
    await loadProcedures();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

consentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#consent-message');
  const formData = new FormData(consentForm);
  const payload = {
    plan_tratamiento_id: Number(formData.get('plan_tratamiento_id')),
    estado: String(formData.get('estado') || '').trim(),
    observaciones: String(formData.get('observaciones') || '').trim()
  };
  const fechaDecision = String(formData.get('fecha_decision') || '').trim();
  if (fechaDecision) payload.fecha_decision = fechaDecision;

  showMessage(message, 'Guardando consentimiento informado...', false);
  try {
    await request('/consents', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    consentForm.reset();
    showMessage(message, 'Consentimiento informado registrado.', false);
    await loadConsents();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

planDecisionForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#decision-message');
  const formData = new FormData(planDecisionForm);
  const planId = Number(formData.get('plan_id'));
  showMessage(message, 'Registrando decisión...', false);

  try {
    await request(`/treatment-plans/${encodeURIComponent(planId)}/decision`, {
      method: 'POST',
      body: JSON.stringify({
        decision: String(formData.get('decision') || '').trim(),
        comentario: String(formData.get('comentario') || '').trim()
      })
    });
    planDecisionForm.reset();
    showMessage(message, 'Decisión registrada y consentimiento actualizado.', false);
    await loadPlanFollowup();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

planVersionForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#version-message');
  const formData = new FormData(planVersionForm);
  const planId = Number(formData.get('plan_id'));
  showMessage(message, 'Creando nueva versión...', false);

  try {
    const result = await request(`/treatment-plans/${encodeURIComponent(planId)}/versions`, {
      method: 'POST',
      body: JSON.stringify({
        diagnostico: String(formData.get('diagnostico') || '').trim(),
        plan_propuesto: String(formData.get('plan_propuesto') || '').trim(),
        observaciones: String(formData.get('observaciones') || '').trim()
      })
    });
    planVersionForm.reset();
    showMessage(message, result.message || 'Nueva versión registrada.', false);
    await loadPlanFollowup();
    if (result.id) {
      versionPlanSelect.value = String(result.id);
      await loadPlanVersions(result.id);
    }
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

historyForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const pacienteId = Number(historyPatientSelect.value);
  if (!pacienteId) return;
  await loadPatientHistory(pacienteId);
});

followUpForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#followup-message');
  const formData = new FormData(followUpForm);
  showMessage(message, 'Programando siguiente cita...', false);

  try {
    await request('/continuity/next-appointment', {
      method: 'POST',
      body: JSON.stringify({
        paciente_id: Number(formData.get('paciente_id')),
        consultorio_id: Number(formData.get('consultorio_id')),
        inicio: String(formData.get('inicio') || '').trim(),
        fin: String(formData.get('fin') || '').trim(),
        motivo: String(formData.get('motivo') || '').trim()
      })
    });
    followUpForm.reset();
    showMessage(message, 'Siguiente cita de continuidad programada.', false);
    await loadAppointments();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

dischargeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#discharge-message');
  const formData = new FormData(dischargeForm);
  const payload = {
    paciente_id: Number(formData.get('paciente_id')),
    motivo_alta: String(formData.get('motivo_alta') || '').trim(),
    observaciones: String(formData.get('observaciones') || '').trim()
  };
  const planId = String(formData.get('plan_tratamiento_id') || '').trim();
  if (planId) payload.plan_tratamiento_id = Number(planId);

  showMessage(message, 'Registrando alta clínica...', false);
  try {
    await request('/continuity/discharge', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    dischargeForm.reset();
    showMessage(message, 'Alta clínica registrada correctamente.', false);
    await loadContinuityData();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

reportsFilterForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  await loadControlReports();
});

clinicalAttentionForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#clinical-attention-message');
  const formData = new FormData(clinicalAttentionForm);
  showMessage(message, 'Guardando evaluación clínica...', false);

  try {
    await request('/clinical-attentions', {
      method: 'POST',
      body: JSON.stringify({
        paciente_id: Number(formData.get('paciente_id')),
        motivo_consulta: String(formData.get('motivo_consulta') || '').trim(),
        anamnesis: String(formData.get('anamnesis') || '').trim(),
        antecedentes: String(formData.get('antecedentes') || '').trim(),
        alergias: String(formData.get('alergias') || '').trim(),
        examen_bucal: String(formData.get('examen_bucal') || '').trim(),
        observaciones: String(formData.get('observaciones') || '').trim()
      })
    });
    clinicalAttentionForm.reset();
    showMessage(message, 'Anamnesis y examen bucal registrados correctamente.', false);
    await loadClinicalAttentions();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

userForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#user-message');
  const userPayload = Object.fromEntries(new FormData(userForm).entries());
  showMessage(message, 'Creando usuario...', false);

  try {
    await request('/users', {
      method: 'POST',
      body: JSON.stringify(userPayload)
    });
    userForm.reset();
    showMessage(message, 'Usuario creado correctamente.', false);
    await loadClinicManagement();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

document.querySelector('#users-body').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-user-id]');
  if (!button) return;

  const message = document.querySelector('#user-message');
  showMessage(message, 'Actualizando estado de usuario...', false);
  try {
    await request(`/users/${encodeURIComponent(button.dataset.userId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ activo: button.dataset.nextActive === 'true' })
    });
    showMessage(message, 'Estado de usuario actualizado.', false);
    await loadClinicManagement();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

odontologistForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#odontologist-message');
  const odontologist = Object.fromEntries(new FormData(odontologistForm).entries());
  showMessage(message, 'Guardando odontólogo...', false);

  try {
    await request('/odontologists', {
      method: 'POST',
      body: JSON.stringify(odontologist)
    });
    odontologistForm.reset();
    showMessage(message, 'Odontólogo registrado correctamente.', false);
    await loadClinicManagement();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

chairForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#chair-message');
  const chair = Object.fromEntries(new FormData(chairForm).entries());
  showMessage(message, 'Guardando sillón...', false);

  try {
    await request('/chairs', {
      method: 'POST',
      body: JSON.stringify(chair)
    });
    chairForm.reset();
    showMessage(message, 'Sillón registrado correctamente.', false);
    await loadClinicManagement();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

blockForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = document.querySelector('#block-form-message');
  const block = Object.fromEntries(new FormData(blockForm).entries());
  block.consultorio_id = Number(block.consultorio_id);
  showMessage(message, 'Guardando bloqueo...', false);

  try {
    await request('/blocks', {
      method: 'POST',
      body: JSON.stringify(block)
    });
    blockForm.reset();
    showMessage(message, 'Bloqueo de mantenimiento creado.', false);
    await loadBlockManagement();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

document.querySelector('#blocks-body').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-block-id]');
  if (!button) return;

  const message = document.querySelector('#block-form-message');
  showMessage(message, 'Desactivando bloqueo...', false);
  try {
    await request(`/blocks/${encodeURIComponent(button.dataset.blockId)}/cancel`, {
      method: 'PATCH'
    });
    showMessage(message, 'Bloqueo desactivado.', false);
    await loadBlockManagement();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

document.querySelector('#chairs-body').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-chair-id]');
  if (!button) return;

  const message = document.querySelector('#chair-message');
  showMessage(message, 'Actualizando sillón...', false);
  try {
    await request(`/chairs/${encodeURIComponent(button.dataset.chairId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ activo: button.dataset.nextActive === 'true' })
    });
    showMessage(message, 'Estado del sillón actualizado.', false);
    await loadClinicManagement();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

async function restoreSession() {
  if (!localStorage.getItem(tokenKey)) {
    setAuthenticated(false);
    return;
  }

  try {
    const data = await request('/auth/me');
    if (!openDashboardForUser(data.user)) return;
    await loadDashboardData(data.user);
  } catch (error) {
    setAuthenticated(false);
    showMessage(document.querySelector('#login-message'), error.message, true);
  }
}

localStorage.removeItem(legacyUserKey);
restoreSession();
