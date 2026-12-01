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
  price: number;
}

/** One row of the owner's summary. */
export interface ServiceSummaryRecord {
  serviceId: string;
  serviceName: string;
  price: number;
  upcomingAppointments: number;
  expectedRevenue: number;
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
  getServiceSummary(businessId: string, now: Date): Promise<ServiceSummaryRecord[]>;
}

/**
 * Prisma's `contains` does not escape LIKE wildcards, so a search for "%" would
 * match every row. Escape them (backslash is Postgres's LIKE escape character).
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/** Optional filters → Prisma `where` (exported for unit tests). */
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
      // Same filter, run in parallel. A row written between the two queries can
      // make `total` off by one for that response (normal for offset pagination).
      const [items, total] = await Promise.all([
        db.business.findMany({
          where,
          select: businessFields,
          orderBy: [{ name: 'asc' }, { id: 'asc' }], // id breaks ties, so pages are stable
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

    /**
     * Computed by Postgres in one GROUP BY query. The upcoming / not-cancelled
     * conditions sit in the LEFT JOIN, not in WHERE, so services without
     * bookings still appear with 0. ${values} are sent as bind parameters.
     */
    async getServiceSummary(businessId, now) {
      const rows = await db.$queryRaw<
        { serviceId: string; serviceName: string; price: Prisma.Decimal; upcomingAppointments: number; expectedRevenue: Prisma.Decimal }[]
      >`
        SELECT s.id                          AS "serviceId",
               s.name                        AS "serviceName",
               s.price                       AS "price",
               COUNT(a.id)::int              AS "upcomingAppointments",
               (COUNT(a.id) * s.price)::numeric(12, 2) AS "expectedRevenue"
        FROM services s
        LEFT JOIN appointments a
               ON a.service_id = s.id
              AND a.start_time > ${now}
              AND a.status <> 'Cancelled'
        WHERE s.business_id = ${businessId}::uuid
        GROUP BY s.id, s.name, s.price
        ORDER BY s.name, s.id
      `;
      return rows.map((r) => ({
        serviceId: r.serviceId,
        serviceName: r.serviceName,
        price: Number(r.price),
        upcomingAppointments: r.upcomingAppointments,
        expectedRevenue: Number(r.expectedRevenue),
      }));
    },
  };
}
