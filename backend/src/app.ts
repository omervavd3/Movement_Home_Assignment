import express, { type Express } from 'express';
import type { Container } from './container';

/**
 * Builds the Express app from an explicit set of dependencies. No globals and
 * no listening here, so tests can create an app and call it with supertest.
 */
export function createApp(_container: Container): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  // Public liveness probe, used by the Docker healthcheck.
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  return app;
}
