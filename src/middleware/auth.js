import { timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { ApiError } from '../errors.js';

const equal = (a, b) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
};

// Every write needs the catalog API key. The key is compared in constant time
// and never logged. With no key configured, writes are closed rather than open.
export function requireApiKey(req, _res, next) {
  if (!config.apiKey) {
    return next(ApiError.unavailable('Writes are disabled: this deployment has no API_KEY configured'));
  }
  const provided = req.get('x-api-key') ?? '';
  if (!provided || !equal(provided, config.apiKey)) {
    return next(ApiError.unauthorized());
  }
  return next();
}
