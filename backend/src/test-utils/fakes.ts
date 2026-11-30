import { randomUUID } from 'node:crypto';
import { ConflictError, UnauthorizedError } from '../common/errors/app-error';
import type { PasswordHasher } from '../common/security/password-hasher';
import type { TokenService } from '../common/auth/token-service';
import type { NewUser, UserRecord, UserRepository } from '../modules/users/users.repository';
import type {
  BusinessFilters,
  BusinessRecord,
  BusinessRepository,
  ServiceRecord,
} from '../modules/businesses/businesses.repository';
import type { PageRequest } from '../common/http/pagination';

/** Instant, readable stand-in for bcrypt: hash("x") = "hashed:x". */
export function createFakeHasher(): PasswordHasher & { hash: jest.Mock; verify: jest.Mock } {
  return {
    hash: jest.fn(async (plain: string) => `hashed:${plain}`),
    verify: jest.fn(async (plain: string, hash: string) => hash === `hashed:${plain}`),
  };
}

/** Token = "token:<id>:<role>"; anything else fails verification. */
export function createFakeTokenService(): TokenService {
  return {
    issue: async (user) => ({ accessToken: `token:${user.id}:${user.role}`, expiresIn: 3600 }),
    verify: async (token) => {
      const [prefix, id, role] = token.split(':');
      if (prefix !== 'token' || !id || (role !== 'Client' && role !== 'BusinessOwner')) {
        throw new UnauthorizedError('Invalid or expired access token');
      }
      return { id, role };
    },
  };
}

/** In-memory UserRepository with the same contract as the Prisma one. */
export function createInMemoryUserRepository(initial: UserRecord[] = []): UserRepository & { rows: UserRecord[] } {
  const rows = [...initial];
  return {
    rows,
    findByEmail: async (email) => rows.find((u) => u.email === email) ?? null,
    findById: async (id) => rows.find((u) => u.id === id) ?? null,
    create: async (user: NewUser) => {
      if (rows.some((u) => u.email === user.email)) throw new ConflictError('Email is already registered');
      const record = { id: randomUUID(), ...user };
      rows.push(record);
      return record;
    },
  };
}

/**
 * In-memory BusinessRepository with the same rules as the Prisma one:
 * category = exact case-insensitive match, search = case-insensitive
 * substring of the name, ordered by name then id, offset pagination.
 */
export function createInMemoryBusinessRepository(
  businesses: BusinessRecord[] = [],
  services: ServiceRecord[] = [],
): BusinessRepository & { list: jest.Mock } {
  const byNameThenId = (a: { name: string; id: string }, b: { name: string; id: string }) =>
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

  return {
    list: jest.fn(async (filters: BusinessFilters, { page, pageSize }: PageRequest) => {
      const matches = businesses
        .filter((b) => !filters.category || b.category.toLowerCase() === filters.category.toLowerCase())
        .filter((b) => !filters.search || b.name.toLowerCase().includes(filters.search.toLowerCase()))
        .sort(byNameThenId);
      return { items: matches.slice((page - 1) * pageSize, page * pageSize), total: matches.length };
    }),
    findById: async (id) => businesses.find((b) => b.id === id) ?? null,
    listServices: async (businessId) => services.filter((s) => s.businessId === businessId).sort(byNameThenId),
  };
}
