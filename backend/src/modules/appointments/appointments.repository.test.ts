import { buildAppointmentWhere } from './appointments.repository';

describe('buildAppointmentWhere', () => {
  it("scopes a client to their own appointments", () => {
    expect(buildAppointmentWhere({ clientId: 'c1' }, {})).toEqual({ clientId: 'c1' });
  });

  it("scopes an owner to their businesses' appointments", () => {
    expect(buildAppointmentWhere({ ownerId: 'o1' }, {})).toEqual({ business: { ownerId: 'o1' } });
  });

  it('adds a start-time range: from inclusive, before exclusive', () => {
    const from = new Date('2026-12-01T00:00:00Z');
    const before = new Date('2026-12-08T00:00:00Z');

    expect(buildAppointmentWhere({ clientId: 'c1' }, { from, before })).toEqual({
      clientId: 'c1',
      startTime: { gte: from, lt: before },
    });
  });

  it('supports an open-ended range and a status filter', () => {
    const from = new Date('2026-12-01T00:00:00Z');

    expect(buildAppointmentWhere({ ownerId: 'o1' }, { from, status: 'Pending' })).toEqual({
      business: { ownerId: 'o1' },
      startTime: { gte: from },
      status: 'Pending',
    });
  });
});
