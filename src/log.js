import pino from 'pino';
import { config } from './config.js';

// Headers that carry credentials never reach a log line. The list lives with
// the logger so every request log is covered, not just the ones we remember.
export const logOptions = {
  level: config.logLevel,
  base: undefined,
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      'req.headers["x-api-key"]',
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
    ],
    censor: '[redacted]',
  },
};

export const logger = pino(logOptions);
