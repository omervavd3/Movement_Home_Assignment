import type { Db } from '../../infra/db';
import type { Prisma } from '../../generated/prisma/client';
import { offsetOf, type PageRequest } from '../../common/http/pagination';

export interface BusinessRecord {
  id: string;
  name: string;
  category: string;
  ownerId: string;
}

export interface ServiceRecord {
  id: string;
  businessId: string;
  name: string;
  durationMinutes: number;
  /** Converted from the database DECIMAL(10,2). */
  price: number;
}

export interface BusinessFilters {
  category?: string;
  search?: string;
}

export interface BusinessRepository {
  /** One page of matching businesses plus the total number of matches. */
  list(filters: BusinessFilters, page: PageRequest): Promise<{ items: BusinessRecord[]; total: number }>;
  findById(id: string): Promise<BusinessRecord | null>;
  listServices(businessId: string): Promise<ServiceRecord[]>;
  findServiceById(id: string): Promise<ServiceRecord | null>;
}

/**
 * Prisma's `contains` becomes `ILIKE '%' || value || '%'` and does NOT escape
 * LIKE wildcards, so a search for "%" would match every row. Escape them
 * (backslash is Postgres's default LIKE escape character).
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/**
 * Turns the optional filters into a Prisma `where`. Exported so the filter
 * logic is unit tested without a database.
 * - category: exact match, case-insensitive
 * - search: literal substring of the name, case-insensitive
 */
export function buildBusinessWhere(filters: BusinessFilters): Prisma.BusinessWhereInput {
  return {
    ...(filters.category && { category: { equals: filters.category, mode: 'insensitive' } }),
    ...(filters.search && { name: { contains: escapeLike(filters.search), mode: 'insensitive' } }),
  };
}

const businessFields = { id: true, name: true, category: true, ownerId: true } as const;
const serviceFields = { id: true, businessId: true, name: true, durationMinutes: true, price: true } as const;

export function createBusinessRepository(db: Db): BusinessRepository {
  return {
    async list(filters, page) {
      const where = buildBusinessWhere(filters);
      // The page and the total use the same `where` and run in parallel on the
      // pool. Not wrapped in a transaction: under Postgres's default isolation
      // that wouldn't give one shared snapshot anyway, and Prisma runs relation
      // loads concurrently on a transaction's single connection (deprecated in
      // pg). Trade-off, standard for offset pagination: a row written between
      // the two queries can make `total` differ by that row for one response.
      const [items, total] = await Promise.all([
        db.business.findMany({
          where,
          select: businessFields,
          // Stable order: id breaks ties between equal names, so rows never
          // jump between pages.
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: offsetOf(page),
          take: page.pageSize,
        }),
        db.business.count({ where }),
      ]);
      return { items, total };
    },

    findById: (id) => db.business.findUnique({ where: { id }, select: businessFields }),

    async listServices(businessId) {
      const services = await db.service.findMany({
        where: { businessId },
        select: serviceFields,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return services.map((s) => ({ ...s, price: s.price.toNumber() }));
    },

    async findServiceById(id) {
      const service = await db.service.findUnique({ where: { id }, select: serviceFields });
      return service && { ...service, price: service.price.toNumber() };
    },
  };
}
