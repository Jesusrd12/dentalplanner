const API_URL = 'http://localhost:3000/api';
const tokenKey = 'dentalplanner_token';
const legacyUserKey = 'dentalplanner_user';
const loginView = document.querySelector('#login-view');
const dashboardView = document.querySelector('#dashboard-view');
const logoutButton = document.querySelector('#logout-button');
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
const dayAgendaForm = document.querySelector('#day-agenda-form');
const weekAgendaForm = document.querySelector('#week-agenda-form');
const dashboardRoles = ['admin', 'asistente', 'odontologo'];
const patientManagementRoles = ['admin', 'asistente'];
let currentUser = null;

function setAuthenticated(isAuthenticated) {
  loginView.classList.toggle('hidden', isAuthenticated);
  dashboardView.classList.toggle('hidden', !isAuthenticated);
  logoutButton.classList.toggle('hidden', !isAuthenticated);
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
  document.querySelector('#welcome-message').textContent = `Sesión iniciada: ${user.nombre}`;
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
  element.textContent = text;
  element.classList.toggle('error', Boolean(isError));
}

function dateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addCalendarDays(value, days) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return dateInputValue(date);
}

function getMonday(value) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return dateInputValue(date);
}

function formatAgendaDateTime(value) {
  const date = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('es');
}

function appendRow(body, values) {
  const row = document.createElement('tr');
  values.forEach((value) => {
    const cell = document.createElement('td');
    cell.textContent = value == null ? '' : String(value);
    row.append(cell);
  });
  body.append(row);
}

async function loadDayAgenda() {
  const date = dayAgendaForm.elements.date.value;
  const message = document.querySelector('#day-agenda-message');
  const metrics = document.querySelector('#day-agenda-metrics');
  const appointmentsBody = document.querySelector('#day-appointments-body');
  const blocksBody = document.querySelector('#day-blocks-body');
  const availabilityBody = document.querySelector('#chair-availability-body');
  metrics.replaceChildren();
  appointmentsBody.replaceChildren();
  blocksBody.replaceChildren();
  availabilityBody.replaceChildren();
  showMessage(message, 'Cargando panel del día...', false);

  try {
    const data = await request(`/agenda/day?date=${encodeURIComponent(date)}`);
    const metricLabels = [
      ['Citas', data.metricas.total],
      ['Programadas', data.metricas.programadas],
      ['Confirmadas', data.metricas.confirmadas],
      ['Completadas', data.metricas.completadas],
      ['Canceladas', data.metricas.canceladas],
      ['No asistió', data.metricas.no_asistio]
    ];
    metricLabels.forEach(([label, value]) => {
      const card = document.createElement('div');
      card.className = 'agenda-metric';
      const count = document.createElement('strong');
      count.textContent = String(value);
      const caption = document.createElement('span');
      caption.textContent = label;
      card.append(count, caption);
      metrics.append(card);
    });

    data.citas.forEach((appointment) => {
      appendRow(appointmentsBody, [
        `${formatAgendaDateTime(appointment.inicio)} – ${formatAgendaDateTime(appointment.fin)}`,
        appointment.paciente,
        appointment.odontologo,
        `${appointment.consultorio_codigo} — ${appointment.consultorio}`,
        appointment.estado
      ]);
    });
    data.bloqueos.forEach((block) => {
      appendRow(blocksBody, [
        `${formatAgendaDateTime(block.inicio)} – ${formatAgendaDateTime(block.fin)}`,
        `${block.consultorio_codigo} — ${block.consultorio}`,
        block.motivo
      ]);
    });
    data.disponibilidad_sillones.forEach((chair) => {
      const intervals = chair.intervalos_libres.map((interval) => {
        const start = interval.inicio.slice(11, 16);
        let end = interval.fin.slice(11, 16);
        if (interval.fin.slice(0, 10) !== date && end === '00:00') end = '24:00';
        return `${start}–${end}`;
      });
      appendRow(availabilityBody, [
        `${chair.codigo} — ${chair.nombre}`,
        intervals.length ? intervals.join(', ') : 'Sin intervalos disponibles'
      ]);
    });

    const hasItems = data.citas.length || data.bloqueos.length;
    showMessage(
      message,
      hasItems ? '' : 'No hay citas ni bloqueos para la fecha seleccionada.',
      false
    );
  } catch (error) {
    showMessage(message, error.message, true);
  }
}

async function loadWeekAgenda() {
  const start = weekAgendaForm.elements.start.value;
  const end = weekAgendaForm.elements.end.value;
  const message = document.querySelector('#week-agenda-message');
  const body = document.querySelector('#week-agenda-body');
  body.replaceChildren();
  showMessage(message, 'Cargando agenda semanal...', false);

  try {
    const data = await request(
      `/agenda/week?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`
    );
    const items = [
      ...data.citas.map((appointment) => ({
        inicio: appointment.inicio,
        fin: appointment.fin,
        tipo: 'Cita',
        pacienteMotivo: appointment.paciente,
        odontologo: appointment.odontologo,
        consultorio: `${appointment.consultorio_codigo} — ${appointment.consultorio}`,
        estado: appointment.estado
      })),
      ...data.bloqueos.map((block) => ({
        inicio: block.inicio,
        fin: block.fin,
        tipo: 'Bloqueo',
        pacienteMotivo: block.motivo,
        odontologo: '—',
        consultorio: `${block.consultorio_codigo} — ${block.consultorio}`,
        estado: 'Activo'
      }))
    ].sort((left, right) => left.inicio.localeCompare(right.inicio));

    items.forEach((item) => {
      appendRow(body, [
        `${formatAgendaDateTime(item.inicio)} – ${formatAgendaDateTime(item.fin)}`,
        item.tipo,
        item.pacienteMotivo,
        item.odontologo,
        item.consultorio,
        item.estado
      ]);
    });
    showMessage(
      message,
      items.length ? '' : 'No hay citas ni bloqueos en el rango seleccionado.',
      false
    );
  } catch (error) {
    showMessage(message, error.message, true);
  }
}

async function loadAppointments() {
  const message = document.querySelector('#dashboard-message');
  const body = document.querySelector('#appointments-body');
  body.replaceChildren();
  showMessage(message, 'Cargando agenda...', false);

  try {
    const appointments = await request('/appointments');
    const upcoming = appointments.filter((appointment) => new Date(appointment.inicio) >= new Date());
    if (!upcoming.length) {
      showMessage(message, 'No hay citas próximas registradas.', false);
      return;
    }

    upcoming.forEach((appointment) => {
      const row = document.createElement('tr');
      [
        new Date(appointment.inicio).toLocaleString('es'),
        appointment.paciente,
        appointment.odontologo,
        appointment.consultorio,
        appointment.estado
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

async function loadClinicManagement() {
  const odontologistsBody = document.querySelector('#odontologists-body');
  const chairsBody = document.querySelector('#chairs-body');
  odontologistsBody.replaceChildren();
  chairsBody.replaceChildren();

  try {
    const [odontologists, chairs] = await Promise.all([
      request('/odontologists'),
      request('/chairs')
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

async function loadDashboardData(user) {
  await Promise.all([loadAppointments(), loadDayAgenda(), loadWeekAgenda()]);
  if (user.role === 'admin') {
    await loadClinicManagement();
  }
}

async function refreshAgenda() {
  await Promise.all([loadAppointments(), loadDayAgenda(), loadWeekAgenda()]);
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
document.querySelector('#refresh-button').addEventListener('click', refreshAgenda);
dayAgendaForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  await loadDayAgenda();
});
weekAgendaForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  await loadWeekAgenda();
});
weekAgendaForm.elements.start.addEventListener('change', () => {
  if (weekAgendaForm.elements.start.value) {
    weekAgendaForm.elements.end.value = addCalendarDays(weekAgendaForm.elements.start.value, 6);
  }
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
    await refreshAgenda();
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
    await refreshAgenda();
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
    await refreshAgenda();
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
    await refreshAgenda();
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
const today = dateInputValue(new Date());
dayAgendaForm.elements.date.value = today;
weekAgendaForm.elements.start.value = getMonday(today);
weekAgendaForm.elements.end.value = addCalendarDays(weekAgendaForm.elements.start.value, 6);
restoreSession();
