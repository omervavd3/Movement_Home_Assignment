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
  ServiceSummaryRecord,
} from '../modules/businesses/businesses.repository';
import type { PageRequest } from '../common/http/pagination';
import type {
  AppointmentFilters,
  AppointmentRecord,
  AppointmentRepository,
  AppointmentScope,
  AppointmentStatus,
  NewAppointment,
} from '../modules/appointments/appointments.repository';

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
 * The summary is SQL in the real repository, so here it just returns the
 * prepared rows for a business (the SQL itself is verified against Postgres).
 */
export function createInMemoryBusinessRepository(
  businesses: BusinessRecord[] = [],
  services: ServiceRecord[] = [],
  summaries: Record<string, ServiceSummaryRecord[]> = {},
): BusinessRepository & { list: jest.Mock; getServiceSummary: jest.Mock } {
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
    findServiceById: async (id) => services.find((s) => s.id === id) ?? null,
    getServiceSummary: jest.fn(async (businessId: string, _now: Date) => summaries[businessId] ?? []),
  };
}

/**
 * In-memory AppointmentRepository. Mimics the database rules that matter to
 * the service: the no-overlap constraint (per business, ignoring Cancelled,
 * [start, end) ranges), role scoping, filters, paging, and the conditional
 * status update.
 */
export function createInMemoryAppointmentRepository(
  initial: AppointmentRecord[] = [],
  ownerByBusinessId: Record<string, string> = {},
): AppointmentRepository & { rows: AppointmentRecord[]; list: jest.Mock; updateStatus: jest.Mock } {
  const rows = [...initial];

  const inScope = (a: AppointmentRecord, scope: AppointmentScope) =>
    'clientId' in scope ? a.clientId === scope.clientId : a.businessOwnerId === scope.ownerId;

  return {
    rows,
    create: async (input: NewAppointment) => {
      const clash = rows.some(
        (a) =>
          a.businessId === input.businessId &&
          a.status !== 'Cancelled' &&
          a.startTime < input.endTime &&
          input.startTime < a.endTime,
      );
      if (clash) throw new ConflictError('This time slot is already booked');
      const record: AppointmentRecord = {
        id: randomUUID(),
        ...input,
        status: 'Pending',
        serviceName: `Service ${input.serviceId}`,
        price: 100,
        businessName: `Business ${input.businessId}`,
        businessOwnerId: ownerByBusinessId[input.businessId] ?? 'unknown-owner',
        clientName: `Client ${input.clientId}`,
      };
      rows.push(record);
      return record;
    },
    list: jest.fn(async (scope: AppointmentScope, filters: AppointmentFilters, { page, pageSize }: PageRequest) => {
      const matches = rows
        .filter((a) => inScope(a, scope))
        .filter((a) => !filters.from || a.startTime >= filters.from)
        .filter((a) => !filters.before || a.startTime < filters.before)
        .filter((a) => !filters.status || a.status === filters.status)
        .sort((a, b) => a.startTime.getTime() - b.startTime.getTime() || a.id.localeCompare(b.id));
      return { items: matches.slice((page - 1) * pageSize, page * pageSize), total: matches.length };
    }),
    findById: async (id: string) => rows.find((a) => a.id === id) ?? null,
    updateStatus: jest.fn(async (id: string, from: AppointmentStatus, to: AppointmentStatus) => {
      const row = rows.find((a) => a.id === id && a.status === from);
      if (!row) return null;
      row.status = to;
      return row;
    }),
  };
}
