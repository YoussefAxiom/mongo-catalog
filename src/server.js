import { config } from './config.js';
import { buildApp } from './app.js';
import { connect, close } from './db.js';
import { seed } from './seed.js';
import { logger } from './log.js';

const app = buildApp();

async function main() {
  await connect({ uri: config.mongoUri, dbName: config.mongoDb });
  if (config.seedOnStart) {
    const result = await seed();
    logger.info(result, 'seed check finished');
  }

  const server = app.listen(config.port, () => {
    logger.info({ port: config.port, env: config.env }, 'mongo-catalog listening');
    if (!config.apiKey) logger.warn('API_KEY is empty: write endpoints are closed');
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'shutting down');
    server.close(async () => {
      await close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error) => {
  logger.error({ err: error }, 'failed to start');
  process.exit(1);
});
