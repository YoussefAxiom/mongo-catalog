import { Router } from 'express';
import { getDb } from '../db.js';

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res) => {
  const started = Date.now();
  let db = 'up';
  try {
    await getDb().command({ ping: 1 });
  } catch {
    db = 'down';
  }
  const body = {
    status: db === 'up' ? 'ok' : 'degraded',
    db,
    dbLatencyMs: Date.now() - started,
    uptimeSeconds: Math.round(process.uptime()),
    version: process.env.npm_package_version ?? '1.0.0',
  };
  res.status(db === 'up' ? 200 : 503).json(body);
});
