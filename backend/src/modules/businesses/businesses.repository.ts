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

export function createBusinessRepository(db: Db): BusinessRepository {
  return {
    async list(filters, page) {
      const where = buildBusinessWhere(filters);
      // Both queries use the same `where` and run in one transaction, so the
      // page and the total come from the same snapshot of the data.
      const [items, total] = await db.$transaction([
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
        select: { id: true, businessId: true, name: true, durationMinutes: true, price: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return services.map((s) => ({ ...s, price: s.price.toNumber() }));
    },
  };
}
