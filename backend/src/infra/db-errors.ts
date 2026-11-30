import { Prisma } from '../generated/prisma/client';

/** Prisma's code for a unique constraint violation (Postgres 23505). */
const UNIQUE_VIOLATION = 'P2002';
/** Postgres SQLSTATE for an EXCLUDE constraint violation. */
const EXCLUSION_VIOLATION = '23P01';

export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === UNIQUE_VIOLATION;
}

/**
 * Postgres errors Prisma has no code of its own for arrive (with the pg
 * driver adapter) as a known request error whose meta carries the original
 * SQLSTATE and message:
 *   meta.driverAdapterError.cause = { originalCode: '23P01', originalMessage: '... "constraint_name"' }
 */
function driverCause(err: unknown): { code?: string; message?: string } {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return {};
  const cause = (err.meta?.driverAdapterError as { cause?: { originalCode?: string; originalMessage?: string } } | undefined)
    ?.cause;
  return { code: cause?.originalCode, message: cause?.originalMessage };
}

/** True when the given EXCLUDE constraint rejected the write. */
export function isExclusionViolation(err: unknown, constraint: string): boolean {
  const { code, message } = driverCause(err);
  return code === EXCLUSION_VIOLATION && (message?.includes(`"${constraint}"`) ?? false);
}
