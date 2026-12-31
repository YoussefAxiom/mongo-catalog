process.env.LOG_LEVEL = 'info';
const { logOptions } = await import('../src/log.js');
const pino = (await import('pino')).default;
const { describe, test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;

describe('request logging', () => {
  test('credentials in headers are redacted before they reach the log', () => {
    const lines = [];
    const logger = pino({ ...logOptions, level: 'info' }, { write: (line) => lines.push(line) });
    logger.info(
      {
        req: { method: 'POST', url: '/api/v1/products', headers: { 'x-api-key': 'super-secret-key', authorization: 'Bearer abc123', cookie: 'sid=secret-cookie' } },
      },
      'request completed',
    );
    const output = lines.join('\n');
    assert.equal(output.includes('super-secret-key'), false);
    assert.equal(output.includes('Bearer abc123'), false);
    assert.equal(output.includes('secret-cookie'), false);
    assert.equal(output.includes('[redacted]'), true);
  });
});
