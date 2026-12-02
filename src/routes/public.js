import express from 'express';
import { CLINIC_SLOTS } from '../db.js';
import { isValidDateStr, todayIsoDate, normalizePhone, isValidPhone, createRateLimiter } from '../middleware/security.js';

export function createPublicRouter(db) {
  const router = express.Router();

  const bookingLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 25,
    message: 'Too many booking attempts from this IP. Please wait a minute.',
  });

  // List clinic eye specialists
  router.get('/doctors', (_req, res) => {
    const doctors = db.prepare('SELECT id, name, specialty, bio FROM doctors ORDER BY id ASC').all();
    res.json({ doctors });
  });

  // Return available & booked slots for a doctor on a given date
  router.get('/slots', (req, res) => {
    const doctorId = Number(req.query.doctorId);
    const date = String(req.query.date || '');

    if (!Number.isInteger(doctorId) || doctorId <= 0 || !isValidDateStr(date)) {
      return res.status(400).json({ error: 'Valid doctorId and date (YYYY-MM-DD) are required.' });
    }

    const doc = db.prepare('SELECT id FROM doctors WHERE id = ?').get(doctorId);
    if (!doc) {
      return res.status(404).json({ error: 'Doctor not found.' });
    }

    const bookedRows = db
      .prepare("SELECT slot_time FROM appointments WHERE doctor_id = ? AND appointment_date = ? AND status != 'cancelled'")
      .all(doctorId, date);
    const bookedSet = new Set(bookedRows.map((r) => r.slot_time));

    const slots = CLINIC_SLOTS.map((time) => ({
      time,
      available: !bookedSet.has(time),
    }));

    res.json({ doctorId, date, slots });
  });

  // Create an appointment (double-booking prevented by DB partial unique index)
  router.post('/appointments', bookingLimiter, (req, res) => {
    const doctorId = Number(req.body?.doctorId);
    const date = String(req.body?.date || '').trim();
    const slotTime = String(req.body?.slotTime || '').trim();
    const patientName = String(req.body?.patientName || '').trim().replace(/\s+/g, ' ');
    const patientPhone = normalizePhone(req.body?.patientPhone);

    if (!Number.isInteger(doctorId) || doctorId <= 0) {
      return res.status(400).json({ error: 'Please select a valid doctor.' });
    }
    if (!isValidDateStr(date) || date < todayIsoDate()) {
      return res.status(400).json({ error: 'Please select today or a future date (YYYY-MM-DD).' });
    }
    if (!CLINIC_SLOTS.includes(slotTime)) {
      return res.status(400).json({ error: 'Please select a valid clinic time slot.' });
    }
    if (patientName.length < 2 || patientName.length > 80) {
      return res.status(400).json({ error: 'Patient name must be between 2 and 80 characters.' });
    }
    if (!isValidPhone(patientPhone)) {
      return res.status(400).json({ error: 'Please enter a valid phone number (7–15 digits).' });
    }

    const doc = db.prepare('SELECT id, name, specialty FROM doctors WHERE id = ?').get(doctorId);
    if (!doc) {
      return res.status(404).json({ error: 'Selected doctor was not found.' });
    }

    try {
      const info = db
        .prepare(
          `INSERT INTO appointments (doctor_id, appointment_date, slot_time, patient_name, patient_phone, status)
           VALUES (?, ?, ?, ?, ?, 'booked')`
        )
        .run(doctorId, date, slotTime, patientName, patientPhone);

      return res.status(201).json({
        appointment: {
          id: Number(info.lastInsertRowid),
          doctorId: doc.id,
          doctorName: doc.name,
          specialty: doc.specialty,
          date,
          slotTime,
          patientName,
          patientPhone,
          status: 'booked',
        },
      });
    } catch (err) {
      if (String(err.message || '').includes('UNIQUE constraint failed')) {
        return res.status(409).json({
          error: 'This time slot was just booked by another patient. Please pick a different slot.',
        });
      }
      return res.status(500).json({ error: 'Unable to create appointment. Please try again.' });
    }
  });

  return router;
}
