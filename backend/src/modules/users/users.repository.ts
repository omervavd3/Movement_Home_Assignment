import type { Db } from '../../infra/db';
import { isUniqueViolation } from '../../infra/db-errors';
import { ConflictError } from '../../common/errors/app-error';
import type { Role } from '../../common/auth/roles';

/** A user as stored, including the password hash. Never sent to clients as-is. */
export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: Role;
}

export interface NewUser {
  email: string;
  passwordHash: string;
  fullName: string;
  role: Role;
}

export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  /** Throws ConflictError if the email is already taken. */
  create(user: NewUser): Promise<UserRecord>;
}

const userFields = { id: true, email: true, passwordHash: true, fullName: true, role: true } as const;

export function createUserRepository(db: Db): UserRepository {
  return {
    findByEmail: (email) => db.user.findUnique({ where: { email }, select: userFields }),

    findById: (id) => db.user.findUnique({ where: { id }, select: userFields }),

    async create(user) {
      try {
        return await db.user.create({ data: user, select: userFields });
      } catch (err) {
        // Two concurrent registrations with the same email: the unique index decides.
        if (isUniqueViolation(err)) throw new ConflictError('Email is already registered');
        throw err;
      }
    },
  };
}
