/**
 * Seed entry point (`npm run db:seed`, or `node dist/seed/run.js` in Docker).
 * A separate short-lived process, so it opens and closes its own small pool.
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
