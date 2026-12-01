import express, { type Express } from 'express';
import type { Container } from './container';
import { createRequestLogger } from './common/middleware/request-logger';
import { createErrorHandler, notFound } from './common/middleware/error-handler';
import { createAuthenticate } from './common/middleware/auth';
import { createLoginRateLimit } from './common/middleware/login-rate-limit';
import { createAuthRouter } from './modules/auth/auth.routes';
import { createBusinessesRouter } from './modules/businesses/businesses.routes';
import { createAppointmentsRouter } from './modules/appointments/appointments.routes';

/**
 * Builds the Express app from its dependencies, without listening, so tests can
 * use it with supertest. Middleware order matters: see the sections below.
 */
export function createApp(container: Container): Express {
  const { env, logger, tokens, authService, businessService, appointmentService } = container;
  const app = express();

  app.disable('x-powered-by');

  // First, so every request (even one with a bad JSON body) gets a correlation ID and a log line.
  app.use(createRequestLogger({ logger }));
  app.use(express.json({ limit: '100kb' }));

  const authenticate = createAuthenticate({ tokens });

  // --- Public ---
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(
    '/api/auth',
    createAuthRouter({
      authService,
      authenticate,
      loginRateLimit: createLoginRateLimit({ max: env.LOGIN_RATE_LIMIT_MAX, windowMs: env.LOGIN_RATE_LIMIT_WINDOW_MS }),
    }),
  );

  // --- Protected: every /api route below requires a valid access token ---
  app.use('/api', authenticate);

  app.use('/api/businesses', createBusinessesRouter({ businessService }));
  app.use('/api/appointments', createAppointmentsRouter({ appointmentService }));

  // --- Last: unmatched routes, then the error handler for everything above ---
  app.use(notFound);
  app.use(createErrorHandler({ logger }));

  return app;
}
