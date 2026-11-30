import express, { type Express } from 'express';
import { createCaptureLogger } from './capture-logger';
import { createRequestLogger } from '../common/middleware/request-logger';
import { createErrorHandler } from '../common/middleware/error-handler';
import { notFound } from '../common/middleware/not-found';

/**
 * Test-only: an app with the real middleware chain, in the same order as
 * app.ts, around whatever routes the test registers.
 */
export function buildTestApp(registerRoutes: (app: Express) => void) {
  const { logger, lines } = createCaptureLogger();
  const app = express();

  app.use(createRequestLogger({ logger }));
  app.use(express.json({ limit: '1kb' }));
  registerRoutes(app);
  app.use(notFound);
  app.use(createErrorHandler({ logger }));

  return { app, lines };
}
