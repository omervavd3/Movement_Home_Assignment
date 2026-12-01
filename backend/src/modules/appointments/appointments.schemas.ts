import { z } from 'zod';
import { paginationQuery } from '../../common/http/pagination';
import { APPOINTMENT_STATUSES } from './appointments.repository';

const MS_PER_DAY = 86_400_000;

/** Must include a timezone ("Z" or "+02:00"), so the moment is never ambiguous. */
const isoDateTime = z.iso.datetime({ offset: true, error: 'must be an ISO 8601 date-time with a timezone, e.g. 2026-12-01T10:00:00Z' });
const isoDate = z.iso.date();

/** POST /api/appointments */
export const createAppointmentSchema = z.object({
  serviceId: z.uuid('must be a valid UUID'),
  startTime: isoDateTime.transform((value) => new Date(value)),
});

/**
 * GET /api/appointments?from=&to=&status=&page=&pageSize=
 * from/to: a date or a date-time, both inclusive (a date-only `to` covers that whole UTC day).
 */
export const listAppointmentsQuerySchema = z
  .object({
    ...paginationQuery,
    from: z.union([isoDate, isoDateTime]).optional(),
    to: z.union([isoDate, isoDateTime]).optional(),
    status: z.enum(APPOINTMENT_STATUSES).optional(),
  })
  .transform((q, ctx) => {
    const from = q.from ? new Date(q.from) : undefined;
    // Turn the inclusive `to` into an exclusive upper bound.
    const before = q.to
      ? new Date(new Date(q.to).getTime() + (isoDate.safeParse(q.to).success ? MS_PER_DAY : 1))
      : undefined;

    if (from && before && from >= before) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: 'must not be before from' });
      return z.NEVER;
    }
    return { page: q.page, pageSize: q.pageSize, status: q.status, from, before };
  });

/** PATCH /api/appointments/:id/status (nothing moves back to Pending). */
export const updateStatusSchema = z.object({
  status: z.enum(['Confirmed', 'Cancelled']),
});

export const appointmentIdParamsSchema = z.object({
  id: z.uuid('must be a valid UUID'),
});
