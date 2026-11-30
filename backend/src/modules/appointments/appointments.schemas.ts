import { z } from 'zod';
import { paginationQuery } from '../../common/http/pagination';
import { APPOINTMENT_STATUSES } from './appointments.repository';

const MS_PER_DAY = 86_400_000;

/** A full ISO 8601 timestamp WITH a timezone ("Z" or "+02:00"), so there is never any doubt which moment is meant. */
const isoDateTime = z.iso.datetime({ offset: true, error: 'must be an ISO 8601 date-time with a timezone, e.g. 2026-12-01T10:00:00Z' });
const isoDate = z.iso.date();

/** POST /api/appointments */
export const createAppointmentSchema = z.object({
  serviceId: z.uuid('must be a valid UUID'),
  startTime: isoDateTime.transform((value) => new Date(value)),
});

/**
 * GET /api/appointments?from=&to=&status=&page=&pageSize=
 * from/to accept a date (2026-12-01) or a date-time. Both ends are inclusive:
 * a date-only `to` includes that whole day (UTC).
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

/** PATCH /api/appointments/:id/status: an appointment can only move forward to these. */
export const updateStatusSchema = z.object({
  status: z.enum(['Confirmed', 'Cancelled']),
});

export const appointmentIdParamsSchema = z.object({
  id: z.uuid('must be a valid UUID'),
});
