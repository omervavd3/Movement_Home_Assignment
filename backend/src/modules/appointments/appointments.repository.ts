import type { Db } from '../../infra/db';
import type { Prisma } from '../../generated/prisma/client';
import { isExclusionViolation } from '../../infra/db-errors';
import { ConflictError } from '../../common/errors/app-error';
import { offsetOf, type PageRequest } from '../../common/http/pagination';

export const APPOINTMENT_STATUSES = ['Pending', 'Confirmed', 'Cancelled'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** An appointment together with the names needed to display it. */
export interface AppointmentRecord {
  id: string;
  startTime: Date;
  endTime: Date;
  status: AppointmentStatus;
  serviceId: string;
  serviceName: string;
  price: number;
  businessId: string;
  businessName: string;
  /** Used for ownership checks; not sent to clients. */
  businessOwnerId: string;
  clientId: string;
  clientName: string;
}

/** Whose appointments to list: a client's own, or those of an owner's businesses. */
export type AppointmentScope = { clientId: string } | { ownerId: string };

export interface AppointmentFilters {
  /** startTime >= from */
  from?: Date;
  /** startTime < before */
  before?: Date;
  status?: AppointmentStatus;
}

export interface NewAppointment {
  serviceId: string;
  businessId: string;
  clientId: string;
  startTime: Date;
  endTime: Date;
}

export interface AppointmentRepository {
  /** Throws ConflictError if the slot overlaps another active appointment of the business. */
  create(appointment: NewAppointment): Promise<AppointmentRecord>;
  list(scope: AppointmentScope, filters: AppointmentFilters, page: PageRequest): Promise<{ items: AppointmentRecord[]; total: number }>;
  findById(id: string): Promise<AppointmentRecord | null>;
  /**
   * Sets the status only if it is still `from` (optimistic concurrency).
   * Returns null if someone changed it in the meantime.
   */
  updateStatus(id: string, from: AppointmentStatus, to: AppointmentStatus): Promise<AppointmentRecord | null>;
}

/** Name of the EXCLUDE constraint in the init migration. */
const NO_OVERLAP_CONSTRAINT = 'appointments_no_overlap';

/**
 * One select that pulls the appointment plus its service, business and client
 * names. Prisma loads these relations in the same database round trip, so
 * listing N appointments costs a fixed number of queries, not 1 + N (no N+1).
 */
const appointmentSelect = {
  id: true,
  startTime: true,
  endTime: true,
  status: true,
  service: { select: { id: true, name: true, price: true } },
  business: { select: { id: true, name: true, ownerId: true } },
  client: { select: { id: true, fullName: true } },
} satisfies Prisma.AppointmentSelect;

type AppointmentRow = Prisma.AppointmentGetPayload<{ select: typeof appointmentSelect }>;

function toRecord(row: AppointmentRow): AppointmentRecord {
  return {
    id: row.id,
    startTime: row.startTime,
    endTime: row.endTime,
    status: row.status,
    serviceId: row.service.id,
    serviceName: row.service.name,
    price: row.service.price.toNumber(),
    businessId: row.business.id,
    businessName: row.business.name,
    businessOwnerId: row.business.ownerId,
    clientId: row.client.id,
    clientName: row.client.fullName,
  };
}

/** Scope + optional filters → Prisma `where`. Exported for unit tests. */
export function buildAppointmentWhere(scope: AppointmentScope, filters: AppointmentFilters): Prisma.AppointmentWhereInput {
  return {
    ...('clientId' in scope ? { clientId: scope.clientId } : { business: { ownerId: scope.ownerId } }),
    ...((filters.from || filters.before) && {
      startTime: {
        ...(filters.from && { gte: filters.from }),
        ...(filters.before && { lt: filters.before }),
      },
    }),
    ...(filters.status && { status: filters.status }),
  };
}

export function createAppointmentRepository(db: Db): AppointmentRepository {
  const findById = async (id: string) => {
    const row = await db.appointment.findUnique({ where: { id }, select: appointmentSelect });
    return row && toRecord(row);
  };

  return {
    async create(appointment) {
      try {
        // Insert, then read it back with its names. (A create with a nested
        // relation select runs inside an implicit transaction where Prisma loads
        // the relations concurrently on one connection, which pg deprecates.)
        const { id } = await db.appointment.create({ data: appointment, select: { id: true } });
        const created = await findById(id);
        if (!created) throw new Error(`Appointment ${id} not found right after insert`);
        return created;
      } catch (err) {
        // The database enforces "no overlap", even for two requests at the same moment.
        if (isExclusionViolation(err, NO_OVERLAP_CONSTRAINT)) {
          throw new ConflictError('This time slot is already booked');
        }
        throw err;
      }
    },

    async list(scope, filters, page) {
      const where = buildAppointmentWhere(scope, filters);
      // Page and count run in parallel on the pool (see the businesses
      // repository for why this isn't wrapped in a transaction).
      const [rows, total] = await Promise.all([
        db.appointment.findMany({
          where,
          select: appointmentSelect,
          orderBy: [{ startTime: 'asc' }, { id: 'asc' }],
          skip: offsetOf(page),
          take: page.pageSize,
        }),
        db.appointment.count({ where }),
      ]);
      return { items: rows.map(toRecord), total };
    },

    findById,

    async updateStatus(id, from, to) {
      const { count } = await db.appointment.updateMany({ where: { id, status: from }, data: { status: to } });
      return count === 0 ? null : findById(id);
    },
  };
}
