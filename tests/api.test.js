import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../src/app.js';

function dateWithOffset(days) {
  const d = new Date(Date.now() + days * 86400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test('Clinic booking, validation, security & staff management end-to-end', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clinic-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const { app, db } = createApp(dbPath);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => {
    server.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const base = `http://127.0.0.1:${server.address().port}`;
  const tomorrow = dateWithOffset(1);
  const yesterday = dateWithOffset(-1);

  // 1. Security headers & doctors list
  const docRes = await fetch(`${base}/api/doctors`);
  assert.equal(docRes.status, 200);
  assert.equal(docRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(docRes.headers.get('x-frame-options'), 'DENY');
  const { doctors } = await docRes.json();
  assert.equal(doctors.length, 3);
  const doctorId = doctors[0].id;

  // 2. Reject invalid inputs (past date, invalid slot, bad phone)
  const pastRes = await fetch(`${base}/api/appointments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      doctorId,
      date: yesterday,
      slotTime: '10:00',
      patientName: 'Aarav Sharma',
      patientPhone: '+91 9876543210',
    }),
  });
  assert.equal(pastRes.status, 400);

  const badPhoneRes = await fetch(`${base}/api/appointments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      doctorId,
      date: tomorrow,
      slotTime: '10:00',
      patientName: 'Aarav Sharma',
      patientPhone: '123',
    }),
  });
  assert.equal(badPhoneRes.status, 400);

  // 3. Create valid booking
  const bookRes = await fetch(`${base}/api/appointments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      doctorId,
      date: tomorrow,
      slotTime: '10:00',
      patientName: 'Aarav Sharma',
      patientPhone: '+91 9876543210',
    }),
  });
  assert.equal(bookRes.status, 201);
  const { appointment } = await bookRes.json();
  assert.equal(appointment.status, 'booked');

  // 4. Slots endpoint reflects booked slot
  const slotsRes = await fetch(`${base}/api/slots?doctorId=${doctorId}&date=${tomorrow}`);
  assert.equal(slotsRes.status, 200);
  const { slots } = await slotsRes.json();
  assert.equal(slots.find((s) => s.time === '10:00').available, false);
  assert.equal(slots.find((s) => s.time === '10:30').available, true);

  // 5. Prevent double booking of the same slot (DB constraint -> 409)
  const dupRes = await fetch(`${base}/api/appointments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      doctorId,
      date: tomorrow,
      slotTime: '10:00',
      patientName: 'Neha Verma',
      patientPhone: '+91 9123456789',
    }),
  });
  assert.equal(dupRes.status, 409);

  // 6. Staff routes require authentication
  const unauthRes = await fetch(`${base}/api/staff/appointments?date=${tomorrow}`);
  assert.equal(unauthRes.status, 401);

  const badLogin = await fetch(`${base}/api/staff/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'staff@luminaeye.com', password: 'wrong' }),
  });
  assert.equal(badLogin.status, 401);

  // 7. Staff login
  const loginRes = await fetch(`${base}/api/staff/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'staff@luminaeye.com', password: 'Clinic@2026' }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = loginRes.headers.get('set-cookie').split(';')[0];

  // 8. Staff filter by date & search query
  const listRes = await fetch(`${base}/api/staff/appointments?date=${tomorrow}&q=aarav`, {
    headers: { Cookie: cookie },
  });
  assert.equal(listRes.status, 200);
  const { appointments } = await listRes.json();
  assert.equal(appointments.length, 1);
  assert.equal(appointments[0].patientName, 'Aarav Sharma');

  // 9. Staff cancel frees slot for re-booking
  const cancelRes = await fetch(`${base}/api/staff/appointments/${appointment.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ status: 'cancelled' }),
  });
  assert.equal(cancelRes.status, 200);

  const rebookRes = await fetch(`${base}/api/appointments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      doctorId,
      date: tomorrow,
      slotTime: '10:00',
      patientName: 'Neha Verma',
      patientPhone: '+91 9123456789',
    }),
  });
  assert.equal(rebookRes.status, 201);
  const { appointment: rebooked } = await rebookRes.json();

  // 10. Staff mark booking as attended
  const attendRes = await fetch(`${base}/api/staff/appointments/${rebooked.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ status: 'attended' }),
  });
  assert.equal(attendRes.status, 200);
  const { appointment: attended } = await attendRes.json();
  assert.equal(attended.status, 'attended');
});
