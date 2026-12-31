import { ZodError } from 'zod';
import { logger } from './log.js';

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message, details) {
    return new ApiError(400, 'bad_request', message, details);
  }

  static unauthorized(message = 'A valid API key is required for this request') {
    return new ApiError(401, 'unauthorized', message);
  }

  static forbidden(message, details) {
    return new ApiError(403, 'forbidden', message, details);
  }

  static notFound(message = 'Resource not found') {
    return new ApiError(404, 'not_found', message);
  }

  static conflict(message, details) {
    return new ApiError(409, 'conflict', message, details);
  }

  static unavailable(message) {
    return new ApiError(503, 'service_unavailable', message);
  }
}

export function notFoundHandler(req, _res, next) {
  next(ApiError.notFound(`No route matches ${req.method} ${req.path}`));
}

// One error shape for every failure: { error: { code, message, details?, requestId } }.
export function errorHandler(err, req, res, _next) {
  const requestId = req.id;

  // A body that is not valid JSON is the client's mistake, not ours.
  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err)) {
    return res.status(400).json({
      error: { code: 'invalid_json', message: 'Request body is not valid JSON', requestId },
    });
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    return res.status(400).json({
      error: { code: 'validation_error', message: 'Request body or query is invalid', details, requestId },
    });
  }

  if (err instanceof ApiError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details, requestId },
    });
  }

  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern ?? {})[0] ?? 'field';
    return res.status(409).json({
      error: {
        code: 'duplicate_key',
        message: `A record with that ${field} already exists`,
        details: [{ path: field, message: 'must be unique' }],
        requestId,
      },
    });
  }

  logger.error({ err, requestId }, 'unhandled error');
  return res.status(500).json({
    error: { code: 'internal_error', message: 'Something went wrong on our side', requestId },
  });
}
