import express from 'express';
import {
  verifyPassword,
  createSessionToken,
  verifySessionToken,
  parseCookies,
  requireStaff,
  COOKIE_NAME,
  SESSION_TTL_MS,
} from '../auth.js';
import { isValidDateStr, createRateLimiter } from '../middleware/security.js';

const VALID_STATUSES = ['booked', 'attended', 'cancelled'];

export function createStaffRouter(db) {
  const router = express.Router();

  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60_000,
    maxRequests: 20,
    message: 'Too many login attempts. Please try again in a few minutes.',
  });

  router.post('/login', loginLimiter, (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const staff = db.prepare('SELECT id, name, email, password_hash FROM staff WHERE lower(email) = ?').get(email);
    if (!staff || !verifyPassword(password, staff.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = createSessionToken(staff);
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: SESSION_TTL_MS,
      path: '/',
    });

    res.json({ staff: { id: staff.id, name: staff.name, email: staff.email } });
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie(COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  });

  router.get('/me', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const session = verifySessionToken(cookies[COOKIE_NAME]);
    if (!session) {
      return res.status(401).json({ error: 'Not signed in.' });
    }
    res.json({ staff: { id: session.id, name: session.name, email: session.email } });
  });

  router.get('/appointments', requireStaff, (req, res) => {
    const date = req.query.date ? String(req.query.date).trim() : '';
    const status = req.query.status ? String(req.query.status).trim() : '';
    const doctorId = req.query.doctorId ? Number(req.query.doctorId) : 0;
    const q = req.query.q ? String(req.query.q).trim().toLowerCase() : '';

    if (date && !isValidDateStr(date)) {
      return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD.' });
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid status filter.' });
    }

    const clauses = [];
    const params = [];
    if (date) {
      clauses.push('a.appointment_date = ?');
      params.push(date);
    }
    if (status) {
      clauses.push('a.status = ?');
      params.push(status);
    }
    if (Number.isInteger(doctorId) && doctorId > 0) {
      clauses.push('a.doctor_id = ?');
      params.push(doctorId);
    }
    if (q) {
      clauses.push('(lower(a.patient_name) LIKE ? OR lower(a.patient_phone) LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }

    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const appointments = db
      .prepare(
        `SELECT a.id, a.doctor_id AS doctorId, d.name AS doctorName, d.specialty,
                a.appointment_date AS date, a.slot_time AS slotTime,
                a.patient_name AS patientName, a.patient_phone AS patientPhone,
                a.status, a.created_at AS createdAt
         FROM appointments a
         JOIN doctors d ON d.id = a.doctor_id
         ${whereSql}
         ORDER BY a.appointment_date ASC, a.slot_time ASC, a.id ASC`
      )
      .all(...params);

    res.json({ appointments });
  });

  router.patch('/appointments/:id', requireStaff, (req, res) => {
    const id = Number(req.params.id);
    const status = String(req.body?.status || '').trim();

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid appointment ID.' });
    }
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: "Status must be 'booked', 'attended', or 'cancelled'." });
    }

    const existing = db.prepare('SELECT id FROM appointments WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Appointment not found.' });
    }

    try {
      db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, id);
      const updated = db
        .prepare(
          `SELECT a.id, a.doctor_id AS doctorId, d.name AS doctorName, d.specialty,
                  a.appointment_date AS date, a.slot_time AS slotTime,
                  a.patient_name AS patientName, a.patient_phone AS patientPhone, a.status
           FROM appointments a
           JOIN doctors d ON d.id = a.doctor_id
           WHERE a.id = ?`
        )
        .get(id);
      res.json({ appointment: updated });
    } catch (err) {
      if (String(err.message || '').includes('UNIQUE constraint failed')) {
        return res.status(409).json({ error: 'Cannot reactivate: another active booking already holds this slot.' });
      }
      return res.status(500).json({ error: 'Failed to update appointment.' });
    }
  });

  return router;
}
