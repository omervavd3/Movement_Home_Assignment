/**
 * Seed entry point, run as its own short-lived process before the server starts:
 *   dev:    npm run db:seed            (tsx, reads .env)
 *   docker: node dist/seed/run.js      (compiled, env from the container)
 *
 * It creates its own DB client (and pool) and closes it when done; it does not
 * share the server's pool because it is a separate process.
 */
import { loadEnv } from '../config/env';
import { createLogger } from '../common/logger';
import { createBcryptHasher } from '../common/security/password-hasher';
import { createDb } from '../infra/db';
import { seedDatabase } from './seed';

async function main(): Promise<void> {
  const env = loadEnv();
  const logger = createLogger(env);
  const db = createDb({ env, logger });

  try {
    await seedDatabase({ db, hasher: createBcryptHasher(), logger });
  } catch (err) {
    logger.error({ err }, 'Seeding failed');
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

main().catch((err: unknown) => {
  // Only reached if setup itself fails (e.g. invalid env), before a logger exists.
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
