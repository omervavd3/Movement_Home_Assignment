import { ForbiddenError, NotFoundError } from '../../common/errors/app-error';
import { createInMemoryBusinessRepository } from '../../test-utils/fakes';
import type { BusinessRecord, ServiceRecord } from './businesses.repository';
import { createBusinessService } from './businesses.service';

const businesses: BusinessRecord[] = [
  { id: 'b1', name: 'Sharp Cuts', category: 'Barber', ownerId: 'o1' },
  { id: 'b2', name: 'Fade Factory', category: 'Barber', ownerId: 'o1' },
  { id: 'b3', name: 'MoveWell Physio', category: 'Physiotherapy', ownerId: 'o2' },
  { id: 'b4', name: 'Glow Studio', category: 'Beauty', ownerId: 'o2' },
  { id: 'b5', name: 'Sharp Minds Tutoring', category: 'Tutoring', ownerId: 'o3' },
];

const services: ServiceRecord[] = [
  { id: 's1', businessId: 'b1', name: 'Haircut', durationMinutes: 30, price: 80 },
  { id: 's2', businessId: 'b1', name: 'Beard Trim', durationMinutes: 20, price: 50 },
  { id: 's3', businessId: 'b3', name: 'Initial Assessment', durationMinutes: 60, price: 350 },
];

function setup() {
  const repo = createInMemoryBusinessRepository(businesses, services);
  return { service: createBusinessService({ businesses: repo }), repo };
}

describe('BusinessService', () => {
  describe('listBusinesses', () => {
    it('returns a page plus the total count of ALL matches', async () => {
      const { service } = setup();

      const page = await service.listBusinesses({ page: 1, pageSize: 2 });

      expect(page.items).toHaveLength(2);
      expect(page).toMatchObject({ page: 1, pageSize: 2, total: 5, totalPages: 3 });
    });

    it('returns the last, partial page', async () => {
      const { service } = setup();

      const page = await service.listBusinesses({ page: 3, pageSize: 2 });

      expect(page.items).toHaveLength(1);
      expect(page.total).toBe(5);
    });

    it('returns an empty page past the end, but still the real total', async () => {
      const { service } = setup();

      const page = await service.listBusinesses({ page: 10, pageSize: 2 });

      expect(page).toEqual({ items: [], page: 10, pageSize: 2, total: 5, totalPages: 3 });
    });

    it('filters by category and counts only matches', async () => {
      const { service } = setup();

      const page = await service.listBusinesses({ page: 1, pageSize: 20, category: 'barber' });

      expect(page.items.map((b) => b.name)).toEqual(['Fade Factory', 'Sharp Cuts']);
      expect(page.total).toBe(2);
    });

    it('searches the name and combines with category (AND)', async () => {
      const { service } = setup();

      const searchOnly = await service.listBusinesses({ page: 1, pageSize: 20, search: 'sharp' });
      const both = await service.listBusinesses({ page: 1, pageSize: 20, search: 'sharp', category: 'Barber' });

      expect(searchOnly.total).toBe(2);
      expect(both.items.map((b) => b.name)).toEqual(['Sharp Cuts']);
    });

    it('returns zero pages when nothing matches', async () => {
      const { service } = setup();

      const page = await service.listBusinesses({ page: 1, pageSize: 20, search: 'zzz' });

      expect(page).toEqual({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
    });

    it('passes the filters and paging to the repository', async () => {
      const { service, repo } = setup();

      await service.listBusinesses({ page: 2, pageSize: 5, category: 'Beauty', search: 'glow' });

      expect(repo.list).toHaveBeenCalledWith({ category: 'Beauty', search: 'glow' }, { page: 2, pageSize: 5 });
    });

    it('returns DTOs without the owner id', async () => {
      const { service } = setup();

      const page = await service.listBusinesses({ page: 1, pageSize: 1, search: 'glow' });

      expect(page.items).toEqual([{ id: 'b4', name: 'Glow Studio', category: 'Beauty' }]);
    });
  });

  describe('listServices', () => {
    it('returns the services of a business as DTOs', async () => {
      const { service } = setup();

      const result = await service.listServices('b1');

      expect(result).toEqual([
        { id: 's2', name: 'Beard Trim', durationMinutes: 20, price: 50 },
        { id: 's1', name: 'Haircut', durationMinutes: 30, price: 80 },
      ]);
    });

    it('returns an empty list for a business without services', async () => {
      const { service } = setup();

      await expect(service.listServices('b4')).resolves.toEqual([]);
    });

    it('returns 404 for an unknown business', async () => {
      const { service } = setup();

      await expect(service.listServices('missing')).rejects.toThrow(NotFoundError);
    });
  });
});

describe('BusinessService.getSummary', () => {
  const NOW = new Date('2026-12-01T12:00:00Z');
  const owner = { id: 'o1', role: 'BusinessOwner' as const };
  const summaryRows = [
    { serviceId: 's2', serviceName: 'Beard Trim', price: 50, upcomingAppointments: 0, expectedRevenue: 0 },
    { serviceId: 's1', serviceName: 'Haircut', price: 80, upcomingAppointments: 3, expectedRevenue: 240 },
  ];

  function setupSummary() {
    const repo = createInMemoryBusinessRepository(businesses, services, { b1: summaryRows });
    return { service: createBusinessService({ businesses: repo, now: () => NOW }), repo };
  }

  it("returns the owner's per-service summary, including services with no bookings", async () => {
    const { service } = setupSummary();

    await expect(service.getSummary(owner, 'b1')).resolves.toEqual({
      businessId: 'b1',
      businessName: 'Sharp Cuts',
      services: summaryRows,
    });
  });

  it('asks the repository for appointments after "now"', async () => {
    const { service, repo } = setupSummary();

    await service.getSummary(owner, 'b1');

    expect(repo.getServiceSummary).toHaveBeenCalledWith('b1', NOW);
  });

  it.each([
    ['another owner', { id: 'o2', role: 'BusinessOwner' as const }],
    ['a client', { id: 'c1', role: 'Client' as const }],
  ])('returns 403 for %s, without running the summary query', async (_label, user) => {
    const { service, repo } = setupSummary();

    await expect(service.getSummary(user, 'b1')).rejects.toThrow(ForbiddenError);
    expect(repo.getServiceSummary).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown business', async () => {
    const { service } = setupSummary();

    await expect(service.getSummary(owner, 'missing')).rejects.toThrow(NotFoundError);
  });
});
