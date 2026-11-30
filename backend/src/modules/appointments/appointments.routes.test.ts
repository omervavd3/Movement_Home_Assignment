import request from 'supertest';
import { buildTestApp } from '../../test-utils/test-app';
import {
  createFakeTokenService,
  createInMemoryAppointmentRepository,
  createInMemoryBusinessRepository,
} from '../../test-utils/fakes';
import { createAuthenticate } from '../../common/middleware/auth';
import { createAppointmentService } from './appointments.service';
import { createAppointmentsRouter } from './appointments.routes';

const SERVICE_ID = '11111111-1111-4111-8111-111111111111';
const BUSINESS_ID = '22222222-2222-4222-8222-222222222222';
const CLIENT = 'Bearer token:client-1:Client';
const OWNER = 'Bearer token:owner-1:BusinessOwner';

/** Real router, service and auth middleware; in-memory repositories; fixed clock. */
function setup() {
  const businesses = createInMemoryBusinessRepository(
    [{ id: BUSINESS_ID, name: 'Sharp Cuts', category: 'Barber', ownerId: 'owner-1' }],
    [{ id: SERVICE_ID, businessId: BUSINESS_ID, name: 'Haircut', durationMinutes: 30, price: 80 }],
  );
  const appointments = createInMemoryAppointmentRepository([], { [BUSINESS_ID]: 'owner-1' });
  const appointmentService = createAppointmentService({
    appointments,
    businesses,
    now: () => new Date('2026-12-01T12:00:00Z'),
  });
  const { app } = buildTestApp((a) => {
    a.use('/api/appointments', createAuthenticate({ tokens: createFakeTokenService() }), createAppointmentsRouter({ appointmentService }));
  });
  return { app, appointments };
}

const book = (app: Parameters<typeof request>[0], auth: string, body: object) =>
  request(app).post('/api/appointments').set('Authorization', auth).send(body);

describe('POST /api/appointments', () => {
  it('books for a client: 201 with the appointment', async () => {
    const { app } = setup();

    const res = await book(app, CLIENT, { serviceId: SERVICE_ID, startTime: '2026-12-05T10:00:00Z' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'Pending', endTime: '2026-12-05T10:30:00.000Z', client: { id: 'client-1' } });
  });

  it('returns 403 for a business owner', async () => {
    const { app } = setup();

    const res = await book(app, OWNER, { serviceId: SERVICE_ID, startTime: '2026-12-05T10:00:00Z' });

    expect(res.status).toBe(403);
  });

  it('returns 409 for an overlapping slot', async () => {
    const { app } = setup();
    await book(app, CLIENT, { serviceId: SERVICE_ID, startTime: '2026-12-05T10:00:00Z' });

    const res = await book(app, 'Bearer token:client-2:Client', { serviceId: SERVICE_ID, startTime: '2026-12-05T10:15:00Z' });

    expect(res.status).toBe(409);
    expect(res.body.detail).toBe('This time slot is already booked');
  });

  it('returns 400 for a time in the past', async () => {
    const { app } = setup();

    const res = await book(app, CLIENT, { serviceId: SERVICE_ID, startTime: '2026-11-01T10:00:00Z' });

    expect(res.status).toBe(400);
    expect(res.body.detail).toBe('startTime must be in the future');
  });

  it('returns 400 with field errors for an invalid body', async () => {
    const { app } = setup();

    const res = await book(app, CLIENT, { serviceId: 'x', startTime: '2026-12-05 10:00' });

    expect(res.status).toBe(400);
    expect((res.body.errors as { path: string }[]).map((e) => e.path).sort()).toEqual(['serviceId', 'startTime']);
  });

  it('returns 401 without a token', async () => {
    const { app } = setup();

    expect((await request(app).post('/api/appointments').send({})).status).toBe(401);
  });
});

describe('GET /api/appointments', () => {
  it("returns only the caller's appointments, paginated", async () => {
    const { app } = setup();
    await book(app, CLIENT, { serviceId: SERVICE_ID, startTime: '2026-12-05T10:00:00Z' });
    await book(app, 'Bearer token:client-2:Client', { serviceId: SERVICE_ID, startTime: '2026-12-05T11:00:00Z' });

    const mine = await request(app).get('/api/appointments').set('Authorization', CLIENT);
    const owners = await request(app).get('/api/appointments').set('Authorization', OWNER);

    expect(mine.body).toMatchObject({ total: 1, page: 1, pageSize: 20 });
    expect(owners.body.total).toBe(2);
  });

  it('passes from/to/status to the repository as a date range', async () => {
    const { app, appointments } = setup();

    const res = await request(app)
      .get('/api/appointments?from=2026-12-01&to=2026-12-07&status=Pending')
      .set('Authorization', OWNER);

    expect(res.status).toBe(200);
    expect(appointments.list).toHaveBeenCalledWith(
      { ownerId: 'owner-1' },
      { from: new Date('2026-12-01T00:00:00Z'), before: new Date('2026-12-08T00:00:00Z'), status: 'Pending' },
      { page: 1, pageSize: 20 },
    );
  });

  it('returns 400 for a reversed date range', async () => {
    const { app } = setup();

    const res = await request(app).get('/api/appointments?from=2026-12-07&to=2026-12-01').set('Authorization', CLIENT);

    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/appointments/:id/status', () => {
  it('lets the owner confirm, then the client cancel', async () => {
    const { app } = setup();
    const { body: booked } = await book(app, CLIENT, { serviceId: SERVICE_ID, startTime: '2026-12-05T10:00:00Z' });
    const patch = (auth: string, status: string) =>
      request(app).patch(`/api/appointments/${booked.id}/status`).set('Authorization', auth).send({ status });

    const confirmed = await patch(OWNER, 'Confirmed');
    const cancelled = await patch(CLIENT, 'Cancelled');
    const again = await patch(OWNER, 'Confirmed');

    expect(confirmed.body.status).toBe('Confirmed');
    expect(cancelled.body.status).toBe('Cancelled');
    expect(again.status).toBe(409);
  });

  it('returns 400 for a status that cannot be set directly', async () => {
    const { app } = setup();
    const { body: booked } = await book(app, CLIENT, { serviceId: SERVICE_ID, startTime: '2026-12-05T10:00:00Z' });

    const res = await request(app)
      .patch(`/api/appointments/${booked.id}/status`)
      .set('Authorization', OWNER)
      .send({ status: 'Pending' });

    expect(res.status).toBe(400);
  });

  it('returns 403 for a user who is not involved', async () => {
    const { app } = setup();
    const { body: booked } = await book(app, CLIENT, { serviceId: SERVICE_ID, startTime: '2026-12-05T10:00:00Z' });

    const res = await request(app)
      .patch(`/api/appointments/${booked.id}/status`)
      .set('Authorization', 'Bearer token:owner-2:BusinessOwner')
      .send({ status: 'Cancelled' });

    expect(res.status).toBe(403);
  });
});
