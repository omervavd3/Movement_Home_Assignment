import { Prisma } from '../generated/prisma/client';

/** Prisma's code for a unique constraint violation (Postgres 23505). */
const UNIQUE_VIOLATION = 'P2002';

export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === UNIQUE_VIOLATION;
}
