const env = process.env;

const number = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

// A connection string can arrive without credentials, with the user and
// password in their own variables. That keeps the secret out of a URL that
// ends up in a log line or a deployment file.
export function withCredentials(uri, username, password) {
  if (!username || !password) return uri;
  let url;
  try {
    url = new URL(uri);
  } catch {
    return uri;
  }
  if (url.username) return uri;
  url.username = encodeURIComponent(username);
  url.password = encodeURIComponent(password);
  return url.toString();
}

export const config = {
  env: env.NODE_ENV ?? 'development',
  port: number(env.PORT, 3000),
  mongoUri: withCredentials(
    env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017',
    env.MONGODB_USERNAME,
    env.MONGODB_PASSWORD,
  ),
  mongoDb: env.MONGODB_DB ?? 'mongo_catalog',
  // Writes are protected by an API key. An empty key disables writes instead of
  // leaving them open, so a missing environment variable can never publish a
  // writable catalog by accident.
  apiKey: env.API_KEY ?? '',
  logLevel: env.LOG_LEVEL ?? 'info',
  seedOnStart: env.SEED_ON_START === 'true',
  // Behind a proxy (Render, Fly, nginx) the client address comes from
  // X-Forwarded-For. How many proxies to trust is a deployment fact, so it is
  // configuration rather than a constant.
  trustProxy: env.TRUST_PROXY === undefined ? 1 : Number(env.TRUST_PROXY),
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
