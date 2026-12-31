// This file needs its own limits, and the config is read once at import time,
// so it sets the environment before loading the app.
process.env.NODE_ENV = 'test';
process.env.API_KEY = 'test-key';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017';
process.env.MONGODB_DB = `mongo_catalog_rate_${process.pid}`;
process.env.LOG_LEVEL = 'silent';
process.env.RATE_LIMIT_READS = '2';
process.env.RATE_LIMIT_WRITES = '100';

const { buildApp } = await import('../src/app.js');
const { connect, close, getDb } = await import('../src/db.js');
const request = (await import('supertest')).default;
const { after, before, describe, test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;

const app = buildApp();

describe('rate limiting', () => {
  before(async () => {
    await connect({ uri: process.env.MONGODB_URI, dbName: process.env.MONGODB_DB });
  });
  after(async () => {
    await getDb().dropDatabase();
    await close();
  });

  test('the third read inside the window is refused with 429', async () => {
    const first = await request(app).get('/api/v1/products');
    const second = await request(app).get('/api/v1/products');
    const third = await request(app).get('/api/v1/products');
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(third.status, 429);
    assert.equal(third.body.error.code, 'rate_limited');
    assert.ok(third.headers['ratelimit'] || third.headers['x-ratelimit-limit']);
  });

  test('a write does not spend the read budget', async () => {
    // The read budget is already gone from the test above; a write still gets in.
    const write = await request(app).post('/api/v1/products').set('x-api-key', 'test-key').send({});
    assert.equal(write.status, 400);
    assert.equal(write.body.error.code, 'validation_error');
  });
});
