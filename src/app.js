import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDatabase } from './db.js';
import { securityHeaders } from './middleware/security.js';
import { createPublicRouter } from './routes/public.js';
import { createStaffRouter } from './routes/staff.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

/**
 * Build and configure the Express application with an isolated SQLite database.
 */
export function createApp(dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'clinic.db')) {
  const db = initDatabase(dbPath);
  const app = express();

  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '64kb' }));
  app.use(express.static(PUBLIC_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api', createPublicRouter(db));
  app.use('/api/staff', createStaffRouter(db));

  app.get('/staff', (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'staff.html'));
  });

  app.get('/', (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  return { app, db };
}
