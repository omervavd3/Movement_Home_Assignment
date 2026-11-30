import type { Env } from './config/env';
import { createLogger, type Logger } from './common/logger';
import { createDb, type Db } from './infra/db';
import { createBcryptHasher } from './common/security/password-hasher';
import { createJwtTokenService, type TokenService } from './common/auth/token-service';
import { createUserRepository } from './modules/users/users.repository';
import { createAuthService, type AuthService } from './modules/auth/auth.service';
import { createBusinessRepository } from './modules/businesses/businesses.repository';
import { createBusinessService, type BusinessService } from './modules/businesses/businesses.service';
import { createAppointmentRepository } from './modules/appointments/appointments.repository';
import { createAppointmentService, type AppointmentService } from './modules/appointments/appointments.service';

/**
 * Everything the app needs, built in one place: infrastructure first, then
 * repositories, then services. Each piece receives its dependencies
 * explicitly, so any service can be built in a test with fakes instead.
 */
export interface Container {
  env: Env;
  logger: Logger;
  db: Db;
  tokens: TokenService;
  authService: AuthService;
  businessService: BusinessService;
  appointmentService: AppointmentService;
}

/**
 * Composition root: the only place that creates long-lived objects.
 * Creating the DB client here (and nowhere else) guarantees one connection
 * pool per process, shared by every request through injected repositories.
 */
export function buildContainer(env: Env): Container {
  const logger = createLogger(env);
  const db = createDb({ env, logger });

  const hasher = createBcryptHasher();
  const tokens = createJwtTokenService({ secret: env.JWT_SECRET, expiresIn: env.JWT_EXPIRES_IN });

  const userRepository = createUserRepository(db);
  const businessRepository = createBusinessRepository(db);
  const appointmentRepository = createAppointmentRepository(db);

  const authService = createAuthService({ users: userRepository, hasher, tokens });
  const businessService = createBusinessService({ businesses: businessRepository });
  const appointmentService = createAppointmentService({
    appointments: appointmentRepository,
    businesses: businessRepository,
  });

  return { env, logger, db, tokens, authService, businessService, appointmentService };
}

/** Releases resources held by the container: closes the DB connection pool. */
export async function disposeContainer(container: Container): Promise<void> {
  await container.db.$disconnect();
}
