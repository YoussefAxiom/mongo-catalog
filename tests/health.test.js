import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, startDb, stopDb } from './helpers.js';

describe('service surface', () => {
  before(startDb);
  after(stopDb);

  test('GET /health reports the database is up', async () => {
    const response = await request(app).get('/health');
    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'ok');
    assert.equal(response.body.db, 'up');
    assert.ok(response.headers['x-request-id']);
  });

  test('GET / lists the endpoints', async () => {
    const response = await request(app).get('/');
    assert.equal(response.status, 200);
    assert.equal(response.body.name, 'mongo-catalog');
    assert.ok(response.body.endpoints.includes('GET /api/v1/products'));
  });

  test('GET /openapi.json serves a valid document', async () => {
    const response = await request(app).get('/openapi.json');
    assert.equal(response.status, 200);
    assert.equal(response.body.openapi, '3.0.3');
    assert.ok(response.body.paths['/api/v1/products']);
  });

  test('GET /docs serves the interactive documentation', async () => {
    const response = await request(app).get('/docs/');
    assert.equal(response.status, 200);
    assert.match(response.text, /swagger/i);
  });

  test('an unknown route returns the standard error shape', async () => {
    const response = await request(app).get('/api/v1/nope');
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, 'not_found');
    assert.ok(response.body.error.requestId);
  });

  test('reads are open to any origin', async () => {
    const response = await request(app).get('/api/v1/products');
    assert.equal(response.headers['access-control-allow-origin'], '*');
  });
});
