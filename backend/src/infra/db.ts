import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import type { Env } from '../config/env';
import type { Logger } from '../common/logger';

export type Db = PrismaClient;

/**
 * Creates the application's single Prisma client.
 *
 * The pg driver adapter creates and owns a connection pool (node-postgres
 * `pg.Pool`) from this config. Every request borrows a connection from it for
 * the duration of a query and gives it back, so we never pay a TCP + auth
 * handshake per request, and `max` caps how many connections this process
 * opens against Postgres.
 *
 * Called exactly once, from the composition root (container.ts).
 */
export function createDb({ env, logger }: { env: Env; logger: Logger }): Db {
  const adapter = new PrismaPg(
    {
      connectionString: env.DATABASE_URL,
      max: env.DB_POOL_MAX,
      idleTimeoutMillis: 30_000, // close connections idle for 30s
      connectionTimeoutMillis: 5_000, // fail fast if no connection is available
    },
    {
      // An idle connection can fail on its own (e.g. Postgres restarts).
      // pg reports that as an 'error' event; without a listener Node would crash.
      onPoolError: (err) => logger.error({ err }, 'Idle database connection error'),
    },
  );

  return new PrismaClient({ adapter });
}

/** Startup check: run one trivial query so a bad DATABASE_URL fails at boot, not on the first request. */
export async function verifyDbConnection(db: Db): Promise<void> {
  await db.$queryRaw`SELECT 1`;
}
