import bcrypt from 'bcryptjs';

/** Services depend on this interface, so tests can pass a fast fake instead of bcrypt. */
export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  verify(plain: string, hash: string): Promise<boolean>;
}

export const BCRYPT_ROUNDS = 12; // a common production default (~250 ms per hash)

/** Async API only: it yields to the event loop, so hashing never blocks other requests. */
export function createBcryptHasher(rounds: number = BCRYPT_ROUNDS): PasswordHasher {
  return {
    hash: (plain) => bcrypt.hash(plain, rounds),
    verify: (plain, hash) => bcrypt.compare(plain, hash),
  };
}
