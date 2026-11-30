import express, { type Express } from 'express';
import type { Container } from './container';
import { createRequestLogger } from './common/middleware/request-logger';
import { createErrorHandler } from './common/middleware/error-handler';
import { notFound } from './common/middleware/not-found';

/**
 * Builds the Express app from an explicit set of dependencies. No globals and
 * no listening here, so tests can create an app and call it with supertest.
 *
 * Order matters:
 *   1. request logger: first, so every request (even a bad JSON body) gets a
 *      correlation ID and a log line
 *   2. body parsing
 *   3. routes
 *   4. 404 for anything unmatched
 *   5. error handler: last, catches everything above
 */
export function createApp(container: Container): Express {
  const { logger } = container;
  const app = express();

  app.disable('x-powered-by');

  app.use(createRequestLogger({ logger }));
  app.use(express.json({ limit: '100kb' }));

  // Public liveness probe, used by the Docker healthcheck.
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(notFound);
  app.use(createErrorHandler({ logger }));

  return app;
}
