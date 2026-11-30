import bcrypt from 'bcryptjs';

/**
 * Password hashing behind a small interface, so services depend on the
 * interface and tests can pass a fast fake instead of real bcrypt.
 */
export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  verify(plain: string, hash: string): Promise<boolean>;
}

/** bcrypt cost factor: 2^12 rounds, a common production default (~250 ms per hash). */
export const BCRYPT_ROUNDS = 12;

/**
 * Uses bcryptjs's async API only. It works in small chunks and yields to the
 * event loop between them, so hashing never blocks other requests (no hashSync).
 */
export function createBcryptHasher(rounds: number = BCRYPT_ROUNDS): PasswordHasher {
  return {
    hash: (plain) => bcrypt.hash(plain, rounds),
    verify: (plain, hash) => bcrypt.compare(plain, hash),
  };
}
