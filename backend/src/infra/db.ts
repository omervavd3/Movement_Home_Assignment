import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import type { Env } from '../config/env';
import type { Logger } from '../common/logger';

export type Db = PrismaClient;

/**
 * Creates the application's single Prisma client; called once, from container.ts.
 * The pg driver adapter owns a node-postgres pool built from this config: each
 * query borrows a connection and returns it, and `max` caps connections to Postgres.
 */
export function createDb({ env, logger }: { env: Env; logger: Logger }): Db {
  const adapter = new PrismaPg(
    {
      connectionString: env.DATABASE_URL,
      max: env.DB_POOL_MAX,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000, // fail fast if no connection is free
    },
    {
      // Without a listener, an idle connection dropping (e.g. Postgres restart) would crash Node.
      onPoolError: (err) => logger.error({ err }, 'Idle database connection error'),
    },
  );

  return new PrismaClient({ adapter });
}

/** Startup check, so a bad DATABASE_URL fails at boot rather than on the first request. */
export async function verifyDbConnection(db: Db): Promise<void> {
  await db.$queryRaw`SELECT 1`;
}
