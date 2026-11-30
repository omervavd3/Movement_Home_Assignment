import { createAppointmentSchema, listAppointmentsQuerySchema } from './appointments.schemas';

describe('createAppointmentSchema', () => {
  const serviceId = '11111111-1111-4111-8111-111111111111';

  it.each(['2026-12-05T10:00:00Z', '2026-12-05T12:00:00+02:00'])('accepts %s and converts it to a Date', (startTime) => {
    const parsed = createAppointmentSchema.parse({ serviceId, startTime });

    expect(parsed.startTime.toISOString()).toBe('2026-12-05T10:00:00.000Z');
  });

  it.each(['2026-12-05T10:00:00', '2026-12-05', 'tomorrow at 10'])('rejects %s (no timezone or not a date-time)', (startTime) => {
    expect(createAppointmentSchema.safeParse({ serviceId, startTime }).success).toBe(false);
  });
});

describe('listAppointmentsQuerySchema', () => {
  it('has no date range by default', () => {
    expect(listAppointmentsQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      status: undefined,
      from: undefined,
      before: undefined,
    });
  });

  it('includes the whole day of a date-only `to`', () => {
    const q = listAppointmentsQuerySchema.parse({ from: '2026-12-01', to: '2026-12-07' });

    expect(q.from?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(q.before?.toISOString()).toBe('2026-12-08T00:00:00.000Z');
  });

  it('includes the exact moment of a date-time `to`', () => {
    const q = listAppointmentsQuerySchema.parse({ to: '2026-12-07T10:00:00Z' });

    expect(q.before?.toISOString()).toBe('2026-12-07T10:00:00.001Z');
  });

  it('rejects `to` before `from`', () => {
    const result = listAppointmentsQuerySchema.safeParse({ from: '2026-12-07', to: '2026-12-01' });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path: ['to'], message: 'must not be before from' });
  });

  it('accepts a single-day range (from = to)', () => {
    expect(listAppointmentsQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-01' }).success).toBe(true);
  });

  it('rejects an unknown status', () => {
    expect(listAppointmentsQuerySchema.safeParse({ status: 'Done' }).success).toBe(false);
  });
});
