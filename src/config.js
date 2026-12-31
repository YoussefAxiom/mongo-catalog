const env = process.env;

const number = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const config = {
  env: env.NODE_ENV ?? 'development',
  port: number(env.PORT, 3000),
  mongoUri: env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017',
  mongoDb: env.MONGODB_DB ?? 'mongo_catalog',
  // Writes are protected by an API key. An empty key disables writes instead of
  // leaving them open, so a missing environment variable can never publish a
  // writable catalog by accident.
  apiKey: env.API_KEY ?? '',
  logLevel: env.LOG_LEVEL ?? 'info',
  seedOnStart: env.SEED_ON_START === 'true',
  pagination: {
    defaultLimit: number(env.DEFAULT_PAGE_SIZE, 20),
    maxLimit: number(env.MAX_PAGE_SIZE, 100),
  },
  rateLimit: {
    windowMs: number(env.RATE_LIMIT_WINDOW_MS, 60_000),
    reads: number(env.RATE_LIMIT_READS, 120),
    writes: number(env.RATE_LIMIT_WRITES, 30),
  },
};
