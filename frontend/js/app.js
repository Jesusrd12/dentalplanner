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
const dashboardRoles = ['admin', 'asistente', 'odontologo'];
const patientManagementRoles = ['admin', 'asistente'];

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
    await loadAppointments();
  } catch (error) {
    showMessage(message, error.message, true);
  }
});

logoutButton.addEventListener('click', signOut);
document.querySelector('#refresh-button').addEventListener('click', loadAppointments);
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

async function restoreSession() {
  if (!localStorage.getItem(tokenKey)) {
    setAuthenticated(false);
    return;
  }

  try {
    const data = await request('/auth/me');
    if (!openDashboardForUser(data.user)) return;
    await loadAppointments();
  } catch (error) {
    setAuthenticated(false);
    showMessage(document.querySelector('#login-message'), error.message, true);
  }
}

localStorage.removeItem(legacyUserKey);
restoreSession();
