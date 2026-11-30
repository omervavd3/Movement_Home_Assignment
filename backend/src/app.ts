import express, { type Express } from 'express';
import type { Container } from './container';
import { createRequestLogger } from './common/middleware/request-logger';
import { createErrorHandler } from './common/middleware/error-handler';
import { notFound } from './common/middleware/not-found';
import { createAuthenticate } from './common/middleware/auth';
import { createLoginRateLimit } from './common/middleware/login-rate-limit';
import { createAuthRouter } from './modules/auth/auth.routes';
import { createBusinessesRouter } from './modules/businesses/businesses.routes';
import { createAppointmentsRouter } from './modules/appointments/appointments.routes';

/**
 * Builds the Express app from an explicit set of dependencies. No globals and
 * no listening here, so tests can create an app and call it with supertest.
 *
 * Order matters:
 *   1. request logger: first, so every request (even a bad JSON body) gets a
 *      correlation ID and a log line
 *   2. body parsing
 *   3. public routes: /health, /api/auth
 *   4. authenticate: everything under /api from here on needs a valid JWT
 *   5. protected routes
 *   6. 404 for anything unmatched
 *   7. error handler: last, catches everything above
 */
export function createApp(container: Container): Express {
  const { env, logger, tokens, authService, businessService, appointmentService } = container;
  const app = express();

  app.disable('x-powered-by');

  app.use(createRequestLogger({ logger }));
  app.use(express.json({ limit: '100kb' }));

  const authenticate = createAuthenticate({ tokens });

  // --- Public ---
  // Liveness probe, used by the Docker healthcheck.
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

  app.use(notFound);
  app.use(createErrorHandler({ logger }));

  return app;
}
