import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { logger } from './log.js';
import { requestId } from './middleware/requestId.js';
import { readLimiter, writeLimiter } from './middleware/rateLimit.js';
import { healthRouter } from './routes/health.js';
import { productsRouter } from './routes/products.js';
import { categoriesRouter } from './routes/categories.js';
import { statsRouter } from './routes/stats.js';
import { openapi } from './openapi.js';
import { config } from './config.js';
import { errorHandler, notFoundHandler } from './errors.js';

export function buildApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.id,
      autoLogging: { ignore: (req) => req.url === '/health' || req.url.startsWith('/docs') },
      customLogLevel: (req, res, err) => (err || res.statusCode >= 500 ? 'error' : 'info'),
    }),
  );
  // The API keeps the full helmet defaults. Only the documentation page, which
  // ships inline scripts of its own, gets a relaxed policy.
  const apiHeaders = helmet();
  // The documentation page ships swagger-ui's own inline scripts and styles, so
  // it gets a policy that allows exactly those instead of no policy at all.
  const docsHeaders = helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'script-src': ["'self'", "'unsafe-inline'"],
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:'],
      },
    },
  });
  app.use((req, res, next) => (req.path === '/docs' || req.path.startsWith('/docs/') ? docsHeaders(req, res, next) : apiHeaders(req, res, next)));
  app.use(compression());
  app.use(express.json({ limit: '100kb' }));

  // Reads are open to any origin so a browser page can query the demo catalog.
  app.use((req, res, next) => {
    if (req.method === 'GET') {
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('access-control-allow-headers', 'content-type, x-api-key, x-request-id');
    }
    if (req.method === 'OPTIONS') {
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('access-control-allow-methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('access-control-allow-headers', 'content-type, x-api-key, x-request-id');
      return res.status(204).end();
    }
    return next();
  });

  app.get('/', (_req, res) => {
    res.json({
      name: 'mongo-catalog',
      version: '1.0.0',
      docs: '/docs',
      openapi: '/openapi.json',
      endpoints: [
        'GET /health',
        'GET /api/v1/stats',
        'GET /api/v1/products',
        'GET /api/v1/products/:id',
        'POST /api/v1/products',
        'PATCH /api/v1/products/:id',
        'POST /api/v1/products/:id/archive',
        'POST /api/v1/products/:id/restore',
        'GET /api/v1/categories',
        'GET /api/v1/categories/:slug',
        'POST /api/v1/categories',
        'PATCH /api/v1/categories/:id',
        'DELETE /api/v1/categories/:id',
      ],
    });
  });

  // The documentation page stays interactive, but it never prints the request
  // it sent: Swagger's curl block echoes every header, including the API key.
  // Hiding it keeps a key typed into the Authorize box out of screenshots and
  // out of anything shared from this page.
  app.use(
    '/docs',
    swaggerUi.serve,
    swaggerUi.setup(openapi, {
      customSiteTitle: 'mongo-catalog API',
      customCss: '.curl-command { display: none; } .request-url { display: none; }',
    }),
  );
  app.get('/openapi.json', (_req, res) => res.json(openapi));

  app.use(healthRouter);
  app.use('/api/v1', readLimiter, writeLimiter, productsRouter, categoriesRouter, statsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
