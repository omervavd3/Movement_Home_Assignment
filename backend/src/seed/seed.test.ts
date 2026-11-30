import pino from 'pino';
import type { Db } from '../infra/db';
import type { PasswordHasher } from '../common/security/password-hasher';
import { seedDatabase } from './seed';

const logger = pino({ level: 'silent' });

function fakeHasher(): PasswordHasher {
  return {
    hash: jest.fn(async () => 'hashed-password'),
    verify: jest.fn(async () => true),
  };
}

/**
 * Minimal stand-in for the Prisma client: just the calls the seed makes.
 * `userCountOutside` is what the first check sees; `userCountInside` is what
 * the re-check inside the transaction sees (to simulate a concurrent seeder).
 */
function fakeDb({ userCountOutside = 0, userCountInside = 0 } = {}) {
  const tx = {
    $executeRaw: jest.fn(async () => 1),
    user: { count: jest.fn(async () => userCountInside), createMany: jest.fn(async () => ({ count: 0 })) },
    business: { createMany: jest.fn(async () => ({ count: 0 })) },
    service: { createMany: jest.fn(async () => ({ count: 0 })) },
    appointment: { createMany: jest.fn(async () => ({ count: 0 })) },
  };
  const db = {
    user: { count: jest.fn(async () => userCountOutside) },
    $transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  return { db: db as unknown as Db, raw: db, tx };
}

describe('seedDatabase', () => {
  it('skips an already seeded database without hashing or writing', async () => {
    const { db, raw } = fakeDb({ userCountOutside: 3 });
    const hasher = fakeHasher();

    const result = await seedDatabase({ db, hasher, logger });

    expect(result).toEqual({ seeded: false, reason: 'database-not-empty' });
    expect(hasher.hash).not.toHaveBeenCalled();
    expect(raw.$transaction).not.toHaveBeenCalled();
  });

  it('seeds an empty database in one transaction, under an advisory lock', async () => {
    const { db, raw, tx } = fakeDb();
    const hasher = fakeHasher();

    const result = await seedDatabase({ db, hasher, logger });

    expect(result).toEqual({ seeded: true, users: 10, businesses: 20, services: 50, appointments: 200 });
    expect(raw.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.appointment.createMany).toHaveBeenCalledTimes(1);
  });

  it('stores the hashed password, never the plain one', async () => {
    const { db, tx } = fakeDb();

    await seedDatabase({ db, hasher: fakeHasher(), logger });

    const users = (tx.user.createMany.mock.calls[0] as unknown as [{ data: { passwordHash: string }[] }])[0].data;
    expect(users).toHaveLength(10);
    expect(users.every((u) => u.passwordHash === 'hashed-password')).toBe(true);
    expect(JSON.stringify(users)).not.toContain('BookIt123!');
  });

  it('inserts parents before children (users, businesses, services, appointments)', async () => {
    const { db, tx } = fakeDb();

    await seedDatabase({ db, hasher: fakeHasher(), logger });

    const order = [
      tx.user.createMany.mock.invocationCallOrder[0],
      tx.business.createMany.mock.invocationCallOrder[0],
      tx.service.createMany.mock.invocationCallOrder[0],
      tx.appointment.createMany.mock.invocationCallOrder[0],
    ];
    expect(order).toEqual([...order].sort((a, b) => a! - b!));
  });

  it('skips if another process seeded while it waited for the lock', async () => {
    const { db, tx } = fakeDb({ userCountOutside: 0, userCountInside: 10 });

    const result = await seedDatabase({ db, hasher: fakeHasher(), logger });

    expect(result).toEqual({ seeded: false, reason: 'database-not-empty' });
    expect(tx.user.createMany).not.toHaveBeenCalled();
  });
});
