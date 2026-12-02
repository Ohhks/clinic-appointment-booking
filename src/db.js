import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from './auth.js';

export const CLINIC_SLOTS = [
  '09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30',
  '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'
];

export function initDatabase(dbPath) {
  const dir = path.dirname(dbPath);
  if (dir && dir !== '.' && !fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS doctors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      specialty TEXT NOT NULL,
      bio TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doctor_id INTEGER NOT NULL REFERENCES doctors(id),
      appointment_date TEXT NOT NULL,
      slot_time TEXT NOT NULL,
      patient_name TEXT NOT NULL,
      patient_phone TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'attended', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Enforce at the database layer that no two active (non-cancelled) bookings share a doctor + date + slot
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_slot
      ON appointments(doctor_id, appointment_date, slot_time)
      WHERE status != 'cancelled';
  `);

  const docCount = db.prepare('SELECT COUNT(*) AS cnt FROM doctors').get().cnt;
  if (docCount === 0) {
    const insertDoc = db.prepare('INSERT INTO doctors (name, specialty, bio) VALUES (?, ?, ?)');
    insertDoc.run('Dr. Ananya Rao', 'Cataract & Anterior Segment', '12+ yrs experience in micro-incision cataract & lens surgery.');
    insertDoc.run('Dr. Vikram Mehta', 'Retina & Diabetic Eye Care', 'Specialist in retinal imaging, laser therapy, and macular care.');
    insertDoc.run('Dr. Priya Nair', 'Pediatric & Optometry', 'Comprehensive vision testing, pediatric squint & dry-eye clinic.');
  }

  const staffCount = db.prepare('SELECT COUNT(*) AS cnt FROM staff').get().cnt;
  if (staffCount === 0) {
    const defaultPass = process.env.STAFF_DEFAULT_PASSWORD || 'Clinic@2026';
    db.prepare('INSERT INTO staff (name, email, password_hash) VALUES (?, ?, ?)').run(
      'Front Desk Admin',
      'staff@luminaeye.com',
      hashPassword(defaultPass)
    );
  }

  return db;
}
