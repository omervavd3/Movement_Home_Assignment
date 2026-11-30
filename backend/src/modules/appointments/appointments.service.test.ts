import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../common/errors/app-error';
import type { AuthUser } from '../../common/auth/roles';
import { createInMemoryAppointmentRepository, createInMemoryBusinessRepository } from '../../test-utils/fakes';
import type { AppointmentRecord } from './appointments.repository';
import { createAppointmentService } from './appointments.service';

const NOW = new Date('2026-12-01T12:00:00Z');
const at = (iso: string) => new Date(iso);

const client: AuthUser = { id: 'client-1', role: 'Client' };
const otherClient: AuthUser = { id: 'client-2', role: 'Client' };
const owner: AuthUser = { id: 'owner-1', role: 'BusinessOwner' };
const otherOwner: AuthUser = { id: 'owner-2', role: 'BusinessOwner' };

function appointment(overrides: Partial<AppointmentRecord>): AppointmentRecord {
  return {
    id: 'a1',
    startTime: at('2026-12-05T10:00:00Z'),
    endTime: at('2026-12-05T10:30:00Z'),
    status: 'Pending',
    serviceId: 's1',
    serviceName: 'Haircut',
    price: 80,
    businessId: 'b1',
    businessName: 'Sharp Cuts',
    businessOwnerId: owner.id,
    clientId: client.id,
    clientName: 'Tom',
    ...overrides,
  };
}

function setup(existing: AppointmentRecord[] = []) {
  const businesses = createInMemoryBusinessRepository(
    [
      { id: 'b1', name: 'Sharp Cuts', category: 'Barber', ownerId: owner.id },
      { id: 'b2', name: 'Glow Studio', category: 'Beauty', ownerId: otherOwner.id },
    ],
    [
      { id: 's1', businessId: 'b1', name: 'Haircut', durationMinutes: 30, price: 80 },
      { id: 's2', businessId: 'b2', name: 'Facial', durationMinutes: 60, price: 250 },
    ],
  );
  const appointments = createInMemoryAppointmentRepository(existing, { b1: owner.id, b2: otherOwner.id });
  const service = createAppointmentService({ appointments, businesses, now: () => NOW });
  return { service, appointments };
}

describe('AppointmentService', () => {
  describe('book', () => {
    it('books a pending appointment ending after the service duration', async () => {
      const { service, appointments } = setup();

      const result = await service.book(client, { serviceId: 's1', startTime: at('2026-12-05T10:00:00Z') });

      expect(result).toMatchObject({
        startTime: '2026-12-05T10:00:00.000Z',
        endTime: '2026-12-05T10:30:00.000Z',
        status: 'Pending',
        business: { id: 'b1' },
        client: { id: client.id },
      });
      expect(appointments.rows).toHaveLength(1);
    });

    it('takes the business from the service, not from the caller', async () => {
      const { service, appointments } = setup();

      await service.book(client, { serviceId: 's2', startTime: at('2026-12-05T10:00:00Z') });

      expect(appointments.rows[0]).toMatchObject({ serviceId: 's2', businessId: 'b2' });
    });

    it('rejects business owners with 403', async () => {
      const { service } = setup();

      await expect(service.book(owner, { serviceId: 's1', startTime: at('2026-12-05T10:00:00Z') })).rejects.toThrow(
        ForbiddenError,
      );
    });

    it('rejects an unknown service with 404', async () => {
      const { service } = setup();

      await expect(service.book(client, { serviceId: 'nope', startTime: at('2026-12-05T10:00:00Z') })).rejects.toThrow(
        NotFoundError,
      );
    });

    it.each([
      ['in the past', '2026-11-30T10:00:00Z'],
      ['exactly now', '2026-12-01T12:00:00Z'],
    ])('rejects a start time %s with 400', async (_label, iso) => {
      const { service } = setup();

      await expect(service.book(client, { serviceId: 's1', startTime: at(iso) })).rejects.toThrow(BadRequestError);
    });

    it('rejects an overlapping slot at the same business with 409', async () => {
      const { service } = setup([appointment({ startTime: at('2026-12-05T10:00:00Z'), endTime: at('2026-12-05T10:30:00Z') })]);

      await expect(service.book(otherClient, { serviceId: 's1', startTime: at('2026-12-05T10:15:00Z') })).rejects.toThrow(
        ConflictError,
      );
    });

    it('allows back-to-back slots and slots freed by a cancellation', async () => {
      const { service } = setup([
        appointment({ id: 'a1', startTime: at('2026-12-05T10:00:00Z'), endTime: at('2026-12-05T10:30:00Z') }),
        appointment({ id: 'a2', startTime: at('2026-12-05T11:00:00Z'), endTime: at('2026-12-05T11:30:00Z'), status: 'Cancelled' }),
      ]);

      await expect(service.book(otherClient, { serviceId: 's1', startTime: at('2026-12-05T10:30:00Z') })).resolves.toBeDefined();
      await expect(service.book(otherClient, { serviceId: 's1', startTime: at('2026-12-05T11:00:00Z') })).resolves.toBeDefined();
    });
  });

  describe('list', () => {
    const data = [
      appointment({ id: 'a1', clientId: client.id, businessId: 'b1', businessOwnerId: owner.id, startTime: at('2026-12-02T09:00:00Z') }),
      appointment({ id: 'a2', clientId: otherClient.id, businessId: 'b1', businessOwnerId: owner.id, startTime: at('2026-12-03T09:00:00Z'), status: 'Confirmed' }),
      appointment({ id: 'a3', clientId: client.id, businessId: 'b2', businessOwnerId: otherOwner.id, startTime: at('2026-12-04T09:00:00Z') }),
    ];

    it('shows a client only their own appointments', async () => {
      const { service, appointments } = setup(data);

      const page = await service.list(client, { page: 1, pageSize: 20 });

      expect(page.items.map((a) => a.id)).toEqual(['a1', 'a3']);
      expect(appointments.list).toHaveBeenCalledWith({ clientId: client.id }, {}, { page: 1, pageSize: 20 });
    });

    it("shows an owner only their businesses' appointments", async () => {
      const { service, appointments } = setup(data);

      const page = await service.list(owner, { page: 1, pageSize: 20 });

      expect(page.items.map((a) => a.id)).toEqual(['a1', 'a2']);
      expect(appointments.list).toHaveBeenCalledWith({ ownerId: owner.id }, {}, expect.anything());
    });

    it('passes date and status filters through and returns totals', async () => {
      const { service, appointments } = setup(data);
      const filters = { from: at('2026-12-03T00:00:00Z'), before: at('2026-12-04T00:00:00Z'), status: 'Confirmed' as const };

      const page = await service.list(owner, { page: 1, pageSize: 20, ...filters });

      expect(page).toMatchObject({ total: 1, totalPages: 1 });
      expect(page.items[0]?.id).toBe('a2');
      expect(appointments.list).toHaveBeenCalledWith({ ownerId: owner.id }, filters, { page: 1, pageSize: 20 });
    });

    it('returns DTOs with display names and without the owner id', async () => {
      const { service } = setup(data);

      const page = await service.list(client, { page: 1, pageSize: 1 });

      expect(page.items[0]).toEqual({
        id: 'a1',
        startTime: '2026-12-02T09:00:00.000Z',
        endTime: '2026-12-05T10:30:00.000Z',
        status: 'Pending',
        service: { id: 's1', name: 'Haircut', price: 80 },
        business: { id: 'b1', name: 'Sharp Cuts' },
        client: { id: client.id, fullName: 'Tom' },
      });
    });
  });

  describe('changeStatus', () => {
    it('lets the owner confirm a pending appointment', async () => {
      const { service } = setup([appointment({ status: 'Pending' })]);

      await expect(service.changeStatus(owner, 'a1', 'Confirmed')).resolves.toMatchObject({ status: 'Confirmed' });
    });

    it.each(['Pending', 'Confirmed'] as const)('lets the owner cancel a %s appointment', async (status) => {
      const { service } = setup([appointment({ status })]);

      await expect(service.changeStatus(owner, 'a1', 'Cancelled')).resolves.toMatchObject({ status: 'Cancelled' });
    });

    it.each(['Pending', 'Confirmed'] as const)('lets the client cancel their own %s appointment', async (status) => {
      const { service } = setup([appointment({ status })]);

      await expect(service.changeStatus(client, 'a1', 'Cancelled')).resolves.toMatchObject({ status: 'Cancelled' });
    });

    it('does not let a client confirm (403)', async () => {
      const { service } = setup([appointment({ status: 'Pending' })]);

      await expect(service.changeStatus(client, 'a1', 'Confirmed')).rejects.toThrow(
        'Only the business owner can confirm an appointment',
      );
    });

    it.each([
      ['another client', otherClient],
      ['another owner', otherOwner],
    ])('rejects %s with 403', async (_label, user) => {
      const { service } = setup([appointment({})]);

      await expect(service.changeStatus(user, 'a1', 'Cancelled')).rejects.toThrow(ForbiddenError);
    });

    it('rejects an unknown appointment with 404', async () => {
      const { service } = setup();

      await expect(service.changeStatus(owner, 'missing', 'Cancelled')).rejects.toThrow(NotFoundError);
    });

    it.each([
      ['Cancelled', 'Confirmed'],
      ['Cancelled', 'Cancelled'],
      ['Confirmed', 'Confirmed'],
    ] as const)('rejects %s → %s with 409', async (from, to) => {
      const { service } = setup([appointment({ status: from })]);

      await expect(service.changeStatus(owner, 'a1', to)).rejects.toThrow(`Cannot change a ${from} appointment to ${to}`);
    });

    it('rejects changes to past appointments with 409', async () => {
      const { service } = setup([appointment({ startTime: at('2026-11-30T10:00:00Z') })]);

      await expect(service.changeStatus(owner, 'a1', 'Cancelled')).rejects.toThrow(
        'Past appointments can no longer be changed',
      );
    });

    it('returns 409 if the status changed between reading and writing', async () => {
      const { service, appointments } = setup([appointment({ status: 'Pending' })]);
      appointments.updateStatus.mockResolvedValueOnce(null);

      await expect(service.changeStatus(owner, 'a1', 'Confirmed')).rejects.toThrow(ConflictError);
    });

    it('only updates if the status is still the one it read', async () => {
      const { service, appointments } = setup([appointment({ status: 'Pending' })]);

      await service.changeStatus(owner, 'a1', 'Confirmed');

      expect(appointments.updateStatus).toHaveBeenCalledWith('a1', 'Pending', 'Confirmed');
    });
  });
});
