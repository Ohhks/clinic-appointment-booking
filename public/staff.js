const loginSection = document.getElementById('loginSection');
const dashboardSection = document.getElementById('dashboardSection');
const logoutBtn = document.getElementById('logoutBtn');
const refreshBtn = document.getElementById('refreshBtn');
const staffAlert = document.getElementById('staffAlert');
const loginForm = document.getElementById('loginForm');
const loginSubmitBtn = document.getElementById('loginSubmitBtn');
const filterDate = document.getElementById('filterDate');
const filterDoctor = document.getElementById('filterDoctor');
const filterStatus = document.getElementById('filterStatus');
const filterSearch = document.getElementById('filterSearch');
const appointmentsBody = document.getElementById('appointmentsBody');
const mobileCards = document.getElementById('mobileCards');
const staffWelcome = document.getElementById('staffWelcome');
const quickDateBtns = document.querySelectorAll('[data-quick-date]');

let searchTimer = null;

function isoWithOffset(days = 0) {
  const d = new Date(Date.now() + days * 86400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function showError(msg) {
  staffAlert.textContent = msg;
  staffAlert.classList.add('show');
}

function clearError() {
  staffAlert.textContent = '';
  staffAlert.classList.remove('show');
}

function createActionButtons(a) {
  const wrap = document.createElement('div');
  wrap.className = 'actions';
  if (a.status !== 'attended') {
    const b1 = document.createElement('button');
    b1.type = 'button';
    b1.className = 'btn btn-sm btn-success';
    b1.textContent = 'Mark Attended';
    b1.addEventListener('click', () => updateStatus(a.id, 'attended'));
    wrap.appendChild(b1);
  }
  if (a.status !== 'cancelled') {
    const b2 = document.createElement('button');
    b2.type = 'button';
    b2.className = 'btn btn-sm btn-danger';
    b2.textContent = 'Cancel';
    b2.addEventListener('click', () => updateStatus(a.id, 'cancelled'));
    wrap.appendChild(b2);
  }
  return wrap;
}

function createBadge(status) {
  const span = document.createElement('span');
  span.className = `badge badge-${status}`;
  span.textContent = status;
  return span;
}

async function loadDoctorsFilter() {
  if (filterDoctor.options.length > 1) return;
  try {
    const res = await fetch('/api/doctors');
    const data = await res.json();
    (data.doctors || []).forEach((d) => {
      const opt = document.createElement('option');
      opt.value = String(d.id);
      opt.textContent = d.name;
      filterDoctor.appendChild(opt);
    });
  } catch {
    // Non-blocking
  }
}

async function checkSession() {
  const res = await fetch('/api/staff/me');
  if (res.ok) {
    const data = await res.json();
    showDashboard(data.staff);
  } else {
    loginSection.style.display = 'block';
    dashboardSection.style.display = 'none';
    logoutBtn.style.display = 'none';
  }
}

function showDashboard(staff) {
  loginSection.style.display = 'none';
  dashboardSection.style.display = 'block';
  logoutBtn.style.display = 'inline-block';
  staffWelcome.textContent = `Signed in as ${staff.name} (${staff.email})`;
  if (!filterDate.value) filterDate.value = isoWithOffset(0);
  loadDoctorsFilter();
  loadAppointments();
}

async function loadAppointments() {
  clearError();
  const params = new URLSearchParams();
  if (filterDate.value) params.set('date', filterDate.value);
  if (filterDoctor.value) params.set('doctorId', filterDoctor.value);
  if (filterStatus.value) params.set('status', filterStatus.value);
  if (filterSearch.value.trim()) params.set('q', filterSearch.value.trim());

  const res = await fetch(`/api/staff/appointments?${params.toString()}`);
  if (res.status === 401) return checkSession();
  const data = await res.json();
  if (!res.ok) return showError(data.error || 'Failed to load appointments.');

  const list = data.appointments || [];
  document.getElementById('statTotal').textContent = list.length;
  document.getElementById('statBooked').textContent = list.filter((a) => a.status === 'booked').length;
  document.getElementById('statAttended').textContent = list.filter((a) => a.status === 'attended').length;
  document.getElementById('statCancelled').textContent = list.filter((a) => a.status === 'cancelled').length;

  appointmentsBody.innerHTML = '';
  mobileCards.innerHTML = '';

  if (list.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.className = 'muted';
    td.textContent = 'No appointments match your filters.';
    tr.appendChild(td);
    appointmentsBody.appendChild(tr);

    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'No appointments match your filters.';
    mobileCards.appendChild(empty);
    return;
  }

  list.forEach((a) => {
    // Desktop table row (XSS-safe DOM creation)
    const tr = document.createElement('tr');

    const tdTime = document.createElement('td');
    const strongTime = document.createElement('strong');
    strongTime.textContent = a.slotTime;
    const subDate = document.createElement('div');
    subDate.className = 'muted';
    subDate.textContent = a.date;
    tdTime.append(strongTime, subDate);

    const tdName = document.createElement('td');
    tdName.textContent = a.patientName;

    const tdPhone = document.createElement('td');
    tdPhone.textContent = a.patientPhone;

    const tdDoc = document.createElement('td');
    tdDoc.textContent = a.doctorName;

    const tdStatus = document.createElement('td');
    tdStatus.appendChild(createBadge(a.status));

    const tdActions = document.createElement('td');
    tdActions.appendChild(createActionButtons(a));

    tr.append(tdTime, tdName, tdPhone, tdDoc, tdStatus, tdActions);
    appointmentsBody.appendChild(tr);

    // Mobile card
    const card = document.createElement('div');
    card.className = 'appt-card';
    const top = document.createElement('div');
    top.className = 'appt-card-top';
    const timeTitle = document.createElement('strong');
    timeTitle.textContent = `${a.date} · ${a.slotTime}`;
    top.append(timeTitle, createBadge(a.status));

    const patientLine = document.createElement('div');
    patientLine.textContent = `${a.patientName} (${a.patientPhone})`;

    const docLine = document.createElement('div');
    docLine.className = 'muted';
    docLine.textContent = a.doctorName;

    card.append(top, patientLine, docLine, createActionButtons(a));
    mobileCards.appendChild(card);
  });
}

async function updateStatus(id, status) {
  clearError();
  const res = await fetch(`/api/staff/appointments/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  const data = await res.json();
  if (!res.ok) return showError(data.error || 'Could not update status.');
  loadAppointments();
}

quickDateBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    quickDateBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const mode = btn.dataset.quickDate;
    if (mode === 'today') filterDate.value = isoWithOffset(0);
    else if (mode === 'tomorrow') filterDate.value = isoWithOffset(1);
    else filterDate.value = '';
    loadAppointments();
  });
});

filterDate.addEventListener('change', () => {
  quickDateBtns.forEach((b) => b.classList.remove('active'));
  loadAppointments();
});
filterDoctor.addEventListener('change', loadAppointments);
filterStatus.addEventListener('change', loadAppointments);
filterSearch.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadAppointments, 220);
});
refreshBtn.addEventListener('click', loadAppointments);

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearError();
  loginSubmitBtn.disabled = true;
  loginSubmitBtn.textContent = 'Signing in…';
  try {
    const res = await fetch('/api/staff/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: document.getElementById('staffEmail').value.trim(),
        password: document.getElementById('staffPassword').value,
      }),
    });
    const data = await res.json();
    if (!res.ok) return showError(data.error || 'Invalid credentials.');
    showDashboard(data.staff);
  } finally {
    loginSubmitBtn.disabled = false;
    loginSubmitBtn.textContent = 'Sign In';
  }
});

logoutBtn.addEventListener('click', async () => {
  await fetch('/api/staff/logout', { method: 'POST' });
  checkSession();
});

checkSession();
