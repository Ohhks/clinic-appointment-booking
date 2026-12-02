const doctorGrid = document.getElementById('doctorGrid');
const dateInput = document.getElementById('dateInput');
const slotsWrap = document.getElementById('slotsWrap');
const availBadge = document.getElementById('availBadge');
const selectionPreview = document.getElementById('selectionPreview');
const bookingForm = document.getElementById('bookingForm');
const formAlert = document.getElementById('formAlert');
const confirmationCard = document.getElementById('confirmationCard');
const confirmRef = document.getElementById('confirmRef');
const ticketGrid = document.getElementById('ticketGrid');
const downloadIcsBtn = document.getElementById('downloadIcsBtn');
const bookAnotherBtn = document.getElementById('bookAnotherBtn');
const submitBtn = document.getElementById('submitBtn');

let doctorsCache = [];
let selectedDoctor = null;
let selectedSlot = null;
let lastConfirmed = null;

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function initialsOf(name) {
  return name
    .replace(/^Dr\.\s*/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase();
}

function showError(msg) {
  formAlert.textContent = msg;
  formAlert.classList.add('show');
  formAlert.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function clearError() {
  formAlert.textContent = '';
  formAlert.classList.remove('show');
}

function updatePreview() {
  if (!selectedDoctor || !selectedSlot) {
    selectionPreview.textContent = 'Select a time slot above to continue.';
    return;
  }
  selectionPreview.textContent = '';
  const strong = document.createElement('strong');
  strong.textContent = `${selectedDoctor.name}`;
  selectionPreview.append('Booking with ', strong, ` on ${dateInput.value} at ${selectedSlot}`);
}

async function loadDoctors() {
  try {
    const res = await fetch('/api/doctors');
    const data = await res.json();
    doctorsCache = data.doctors || [];
    doctorGrid.innerHTML = '';

    doctorsCache.forEach((doc, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'doctor-card' + (idx === 0 ? ' selected' : '');

      const top = document.createElement('div');
      top.className = 'doc-top';
      const av = document.createElement('div');
      av.className = 'doc-avatar';
      av.textContent = initialsOf(doc.name);
      const meta = document.createElement('div');
      const h3 = document.createElement('h3');
      h3.textContent = doc.name;
      const spec = document.createElement('div');
      spec.className = 'doctor-spec';
      spec.textContent = doc.specialty;
      meta.append(h3, spec);
      top.append(av, meta);

      const bio = document.createElement('p');
      bio.className = 'doctor-bio';
      bio.textContent = doc.bio;

      btn.append(top, bio);
      btn.addEventListener('click', () => {
        document.querySelectorAll('.doctor-card').forEach((c) => c.classList.remove('selected'));
        btn.classList.add('selected');
        selectedDoctor = doc;
        selectedSlot = null;
        updatePreview();
        loadSlots();
      });

      doctorGrid.appendChild(btn);
      if (idx === 0) selectedDoctor = doc;
    });

    loadSlots();
  } catch {
    doctorGrid.innerHTML = '<p class="muted">Unable to load doctors. Please refresh.</p>';
  }
}

function renderSlotGroup(title, items) {
  const wrap = document.createElement('div');
  wrap.className = 'slot-group';
  const label = document.createElement('div');
  label.className = 'slot-group-title';
  label.textContent = title;
  const grid = document.createElement('div');
  grid.className = 'slots-grid';

  items.forEach((s) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'slot-btn';
    b.textContent = s.time;
    b.disabled = !s.available;
    if (s.available) {
      b.addEventListener('click', () => {
        document.querySelectorAll('.slot-btn').forEach((x) => x.classList.remove('selected'));
        b.classList.add('selected');
        selectedSlot = s.time;
        clearError();
        updatePreview();
      });
    }
    grid.appendChild(b);
  });

  wrap.append(label, grid);
  return wrap;
}

async function loadSlots() {
  if (!selectedDoctor || !dateInput.value) return;
  availBadge.textContent = 'Checking…';
  slotsWrap.innerHTML = '<p class="muted">Checking available slots…</p>';
  selectedSlot = null;
  updatePreview();

  const res = await fetch(`/api/slots?doctorId=${selectedDoctor.id}&date=${encodeURIComponent(dateInput.value)}`);
  const data = await res.json();
  if (!res.ok) {
    availBadge.textContent = 'Unavailable';
    slotsWrap.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = data.error || 'Could not load slots.';
    slotsWrap.appendChild(p);
    return;
  }

  const slots = data.slots || [];
  const freeCount = slots.filter((s) => s.available).length;
  availBadge.textContent = `${freeCount} of ${slots.length} open`;

  const morning = slots.filter((s) => s.time < '13:00');
  const afternoon = slots.filter((s) => s.time >= '13:00');

  slotsWrap.innerHTML = '';
  if (morning.length) slotsWrap.appendChild(renderSlotGroup('Morning (09:00 – 12:30)', morning));
  if (afternoon.length) slotsWrap.appendChild(renderSlotGroup('Afternoon (14:00 – 16:30)', afternoon));
}

function renderTicket(a) {
  confirmRef.textContent = `Ref #${a.id}`;
  ticketGrid.innerHTML = '';
  const items = [
    ['Patient', a.patientName],
    ['Phone', a.patientPhone],
    ['Specialist', a.doctorName],
    ['Date & Time', `${a.date} · ${a.slotTime}`],
  ];
  items.forEach(([k, v]) => {
    const box = document.createElement('div');
    const kd = document.createElement('div');
    kd.className = 'ticket-k';
    kd.textContent = k;
    const vd = document.createElement('div');
    vd.className = 'ticket-v';
    vd.textContent = v;
    box.append(kd, vd);
    ticketGrid.appendChild(box);
  });
}

downloadIcsBtn.addEventListener('click', () => {
  if (!lastConfirmed) return;
  const a = lastConfirmed;
  const dt = a.date.replace(/-/g, '');
  const [hh, mm] = a.slotTime.split(':').map(Number);
  const start = `${dt}T${String(hh).padStart(2, '0')}${String(mm).padStart(2, '0')}00`;
  const endMin = hh * 60 + mm + 30;
  const end = `${dt}T${String(Math.floor(endMin / 60)).padStart(2, '0')}${String(endMin % 60).padStart(2, '0')}00`;
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lumina Eye Care//Clinic Booking//EN',
    'BEGIN:VEVENT',
    `UID:lumina-${a.id}@luminaeye.com`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:Eye Consultation - ${a.doctorName}`,
    `DESCRIPTION:Patient: ${a.patientName} (${a.patientPhone}) | Ref #${a.id}`,
    'LOCATION:Lumina Eye Care Clinic',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `lumina-appointment-${a.id}.ics`;
  link.click();
  URL.revokeObjectURL(url);
});

bookingForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearError();

  if (!selectedDoctor) return showError('Please select a doctor.');
  if (!selectedSlot) return showError('Please select an available time slot.');

  const patientName = document.getElementById('patientName').value.trim();
  const patientPhone = document.getElementById('patientPhone').value.trim();
  if (patientName.length < 2) return showError('Please enter your full name (at least 2 characters).');
  if (patientPhone.replace(/\D/g, '').length < 7) return showError('Please enter a valid phone number.');

  submitBtn.disabled = true;
  submitBtn.textContent = 'Booking…';

  try {
    const res = await fetch('/api/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctorId: selectedDoctor.id,
        date: dateInput.value,
        slotTime: selectedSlot,
        patientName,
        patientPhone,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || 'Booking failed.');
      if (res.status === 409) loadSlots();
      return;
    }

    lastConfirmed = data.appointment;
    renderTicket(lastConfirmed);
    bookingForm.style.display = 'none';
    confirmationCard.style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch {
    showError('Network error. Please try again.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Confirm Appointment';
  }
});

bookAnotherBtn.addEventListener('click', () => {
  confirmationCard.style.display = 'none';
  bookingForm.style.display = 'block';
  bookingForm.reset();
  dateInput.value = todayIso();
  selectedSlot = null;
  updatePreview();
  loadSlots();
});

dateInput.min = todayIso();
dateInput.value = todayIso();
dateInput.addEventListener('change', loadSlots);
loadDoctors();
