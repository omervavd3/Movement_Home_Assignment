import type { Db } from '../infra/db';
import type { Logger } from '../common/logger';
import type { PasswordHasher } from '../common/security/password-hasher';
import { buildSeedData, SEED_PASSWORD } from './seed-data';

const SEED_LOCK_ID = 4_242_001; // any constant; identifies the seed's advisory lock

export type SeedResult =
  | { seeded: false; reason: 'database-not-empty' }
  | { seeded: true; users: number; businesses: number; services: number; appointments: number };

/**
 * Seeds an empty database only, so it is safe on every startup. One transaction
 * (no partial data); an advisory lock makes concurrent runs (two containers
 * starting at once) wait, and the second one then sees the data and skips.
 */
export async function seedDatabase(deps: {
  db: Db;
  hasher: PasswordHasher;
  logger: Logger;
  now?: Date;
}): Promise<SeedResult> {
  const { db, hasher, logger, now = new Date() } = deps;

  // Cheap check first, so a normal restart doesn't pay for password hashing.
  if ((await db.user.count()) > 0) {
    logger.info('Seed skipped: database already has data');
    return { seeded: false, reason: 'database-not-empty' };
  }

  const data = buildSeedData({ now });
  // All seed users share one documented password, so one hash is enough.
  // Hash outside the transaction: it's slow and needs no DB connection.
  const passwordHash = await hasher.hash(SEED_PASSWORD);

  const inserted = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SEED_LOCK_ID})`;
      if ((await tx.user.count()) > 0) return false; // another run seeded while we waited

      await tx.user.createMany({ data: data.users.map((u) => ({ ...u, passwordHash })) });
      await tx.business.createMany({ data: data.businesses });
      await tx.service.createMany({ data: data.services });
      await tx.appointment.createMany({ data: data.appointments });
      return true;
    },
    { timeout: 30_000 },
  );

  if (!inserted) {
    logger.info('Seed skipped: another process seeded the database first');
    return { seeded: false, reason: 'database-not-empty' };
  }

  const result = {
    seeded: true as const,
    users: data.users.length,
    businesses: data.businesses.length,
    services: data.services.length,
    appointments: data.appointments.length,
  };
  logger.info(result, 'Database seeded');
  return result;
}
