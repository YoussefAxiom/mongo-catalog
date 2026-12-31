import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, startDb, stopDb } from './helpers.js';

describe('documentation page', () => {
  before(startDb);
  after(stopDb);

  test('the docs page never prints a request it sent', async () => {
    const response = await request(app).get('/docs/');
    assert.equal(response.status, 200);
    // Swagger's curl block echoes every header, the API key included. It is
    // hidden by the page's own stylesheet, so the markup must carry the rule.
    assert.match(response.text, /curl-command/);
    assert.equal(/x-api-key/i.test(response.text), false);
  });
});
