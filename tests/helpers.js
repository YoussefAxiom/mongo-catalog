// Environment has to be set before src/config.js is imported, so the app is
// loaded with dynamic imports after the test environment is in place.
process.env.NODE_ENV = 'test';
process.env.API_KEY = 'test-key';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017';
process.env.MONGODB_DB = `mongo_catalog_test_${process.pid}`;
process.env.LOG_LEVEL = 'silent';
process.env.RATE_LIMIT_READS = '100000';
process.env.RATE_LIMIT_WRITES = '100000';

const { buildApp } = await import('../src/app.js');
const { connect, close, getDb } = await import('../src/db.js');
const { ensureIndexes } = await import('../src/db.js');

export const API_KEY = 'test-key';
export const app = buildApp();

export async function startDb() {
  await connect({ uri: process.env.MONGODB_URI, dbName: process.env.MONGODB_DB });
}

export async function resetDb() {
  const db = getDb();
  await db.collection('products').deleteMany({});
  await db.collection('categories').deleteMany({});
  await ensureIndexes(db);
}

export async function stopDb() {
  try {
    await getDb().dropDatabase();
  } finally {
    await close();
  }
}

export function withKey(request) {
  return request.set('x-api-key', API_KEY);
}

export async function createCategory(request, body) {
  const response = await withKey(request(app).post('/api/v1/categories')).send(body);
  if (response.status !== 201) throw new Error(`category setup failed: ${response.status} ${JSON.stringify(response.body)}`);
  return response.body.data;
}

export async function createProduct(request, body) {
  const response = await withKey(request(app).post('/api/v1/products')).send(body);
  if (response.status !== 201) throw new Error(`product setup failed: ${response.status} ${JSON.stringify(response.body)}`);
  return response.body.data;
}
