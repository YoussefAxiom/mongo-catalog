import { config } from '../src/config.js';
import { connect, close } from '../src/db.js';
import { seed } from '../src/seed.js';
import { logger } from '../src/log.js';

const force = process.argv.includes('--force');

try {
  await connect({ uri: config.mongoUri, dbName: config.mongoDb });
  const result = await seed({ force });
  logger.info(result, result.skipped ? 'catalog already has data, nothing seeded' : 'catalog seeded');
} catch (error) {
  logger.error({ err: error }, 'seed failed');
  process.exitCode = 1;
} finally {
  await close();
}
