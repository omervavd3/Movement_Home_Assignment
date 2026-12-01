import request from 'supertest';
import { buildTestApp } from '../../test-utils/test-app';
import { createFakeTokenService, createInMemoryBusinessRepository } from '../../test-utils/fakes';
import { createAuthenticate } from '../../common/middleware/auth';
import { createBusinessService } from './businesses.service';
import { createBusinessesRouter } from './businesses.routes';

const B1 = '11111111-1111-4111-8111-111111111111';
const B2 = '22222222-2222-4222-8222-222222222222';

function setup() {
  const repo = createInMemoryBusinessRepository(
    [
      { id: B1, name: 'Sharp Cuts', category: 'Barber', ownerId: 'o1' },
      { id: B2, name: 'Glow Studio', category: 'Beauty', ownerId: 'o2' },
    ],
    [{ id: 's1', businessId: B1, name: 'Haircut', durationMinutes: 30, price: 80 }],
  );
  const { app } = buildTestApp((a) => {
    a.use('/api/businesses', createBusinessesRouter({ businessService: createBusinessService({ businesses: repo }) }));
  });
  return { app, repo };
}

describe('GET /api/businesses', () => {
  it('applies default paging when no params are given', async () => {
    const { app, repo } = setup();

    const res = await request(app).get('/api/businesses');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 1, pageSize: 20, total: 2, totalPages: 1 });
    expect(repo.list).toHaveBeenCalledWith({ category: undefined, search: undefined }, { page: 1, pageSize: 20 });
  });

  it('reads paging and filters from the query string', async () => {
    const { app, repo } = setup();

    const res = await request(app).get('/api/businesses?page=1&pageSize=5&category=barber&search=%20sharp%20');

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([{ id: B1, name: 'Sharp Cuts', category: 'Barber' }]);
    expect(repo.list).toHaveBeenCalledWith({ category: 'barber', search: 'sharp' }, { page: 1, pageSize: 5 });
  });

  it('treats empty filters as not provided', async () => {
    const { app, repo } = setup();

    await request(app).get('/api/businesses?category=&search=%20%20');

    expect(repo.list).toHaveBeenCalledWith({ category: undefined, search: undefined }, expect.anything());
  });

  it.each([
    ['page=0', 'page'],
    ['page=abc', 'page'],
    ['pageSize=0', 'pageSize'],
    ['pageSize=101', 'pageSize'],
    ['page=1.5', 'page'],
  ])('returns 400 for %s', async (query, field) => {
    const { app } = setup();

    const res = await request(app).get(`/api/businesses?${query}`);

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ path: field, message: expect.any(String) }]);
  });
});

describe('GET /api/businesses/:id/services', () => {
  it('returns the services of the business', async () => {
    const { app } = setup();

    const res = await request(app).get(`/api/businesses/${B1}/services`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: 's1', name: 'Haircut', durationMinutes: 30, price: 80 }]);
  });

  it('returns 404 for an unknown business', async () => {
    const { app } = setup();

    const res = await request(app).get('/api/businesses/33333333-3333-4333-8333-333333333333/services');

    expect(res.status).toBe(404);
  });

  it('returns 400 for an id that is not a UUID', async () => {
    const { app } = setup();

    const res = await request(app).get('/api/businesses/not-a-uuid/services');

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([{ path: 'id', message: 'must be a valid UUID' }]);
  });
});

describe('GET /api/businesses/:id/summary', () => {
  function setupWithAuth() {
    const repo = createInMemoryBusinessRepository(
      [{ id: B1, name: 'Sharp Cuts', category: 'Barber', ownerId: 'o1' }],
      [],
      { [B1]: [{ serviceId: 's1', serviceName: 'Haircut', price: 80, upcomingAppointments: 2, expectedRevenue: 160 }] },
    );
    const { app } = buildTestApp((a) => {
      a.use(
        '/api/businesses',
        createAuthenticate({ tokens: createFakeTokenService() }),
        createBusinessesRouter({ businessService: createBusinessService({ businesses: repo }) }),
      );
    });
    return app;
  }

  it('returns the summary to the owner', async () => {
    const res = await request(setupWithAuth()).get(`/api/businesses/${B1}/summary`).set('Authorization', 'Bearer token:o1:BusinessOwner');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      businessId: B1,
      businessName: 'Sharp Cuts',
      services: [{ serviceId: 's1', serviceName: 'Haircut', price: 80, upcomingAppointments: 2, expectedRevenue: 160 }],
    });
  });

  it.each([
    ['another owner', 'Bearer token:o2:BusinessOwner'],
    ['a client', 'Bearer token:c1:Client'],
  ])('returns 403 to %s', async (_label, auth) => {
    const res = await request(setupWithAuth()).get(`/api/businesses/${B1}/summary`).set('Authorization', auth);

    expect(res.status).toBe(403);
  });

  it('returns 401 without a token', async () => {
    expect((await request(setupWithAuth()).get(`/api/businesses/${B1}/summary`)).status).toBe(401);
  });

  it('returns 404 for an unknown business and 400 for a bad id', async () => {
    const app = setupWithAuth();
    const owner = 'Bearer token:o1:BusinessOwner';

    expect((await request(app).get(`/api/businesses/${B2}/summary`).set('Authorization', owner)).status).toBe(404);
    expect((await request(app).get('/api/businesses/abc/summary').set('Authorization', owner)).status).toBe(400);
  });
});
