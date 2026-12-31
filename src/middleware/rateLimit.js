import rateLimit from 'express-rate-limit';
import { config } from '../config.js';

const handler = (req, res) => {
  res.status(429).json({
    error: {
      code: 'rate_limited',
      message: 'Too many requests; slow down and retry after the window resets',
      requestId: req.id,
    },
  });
};

const base = {
  windowMs: config.rateLimit.windowMs,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler,
};

// Each request counts against exactly one budget: reads against the read limit,
// writes against the stricter write limit.
export const readLimiter = rateLimit({ ...base, limit: config.rateLimit.reads, skip: (req) => req.method !== 'GET' });
export const writeLimiter = rateLimit({ ...base, limit: config.rateLimit.writes, skip: (req) => req.method === 'GET' });
