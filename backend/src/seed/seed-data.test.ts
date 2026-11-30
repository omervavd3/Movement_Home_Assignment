import { buildSeedData } from './seed-data';

const NOW = new Date('2026-12-01T12:00:00Z');

function sequentialIds() {
  let n = 0;
  return () => `id-${++n}`;
}

describe('buildSeedData', () => {
  const data = buildSeedData({ now: NOW, newId: sequentialIds() });

  it('builds the expected amounts of data', () => {
    expect(data.users).toHaveLength(10);
    expect(data.businesses).toHaveLength(20);
    expect(data.services).toHaveLength(50);
    expect(data.appointments).toHaveLength(200);
  });

  it('has 5 owners and 5 clients with unique emails', () => {
    expect(data.users.filter((u) => u.role === 'BusinessOwner')).toHaveLength(5);
    expect(data.users.filter((u) => u.role === 'Client')).toHaveLength(5);
    expect(new Set(data.users.map((u) => u.email)).size).toBe(10);
  });

  it('gives every owner 4 businesses and every business an owner', () => {
    const ownerIds = new Set(data.users.filter((u) => u.role === 'BusinessOwner').map((u) => u.id));
    for (const business of data.businesses) {
      expect(ownerIds.has(business.ownerId)).toBe(true);
    }
    for (const ownerId of ownerIds) {
      expect(data.businesses.filter((b) => b.ownerId === ownerId)).toHaveLength(4);
    }
  });

  it('only books clients, for services of the right business', () => {
    const clientIds = new Set(data.users.filter((u) => u.role === 'Client').map((u) => u.id));
    const serviceById = new Map(data.services.map((s) => [s.id, s]));

    for (const appt of data.appointments) {
      expect(clientIds.has(appt.clientId)).toBe(true);
      expect(serviceById.get(appt.serviceId)?.businessId).toBe(appt.businessId);
    }
  });

  it('sets endTime to startTime + service duration', () => {
    const serviceById = new Map(data.services.map((s) => [s.id, s]));

    for (const appt of data.appointments) {
      const minutes = (appt.endTime.getTime() - appt.startTime.getTime()) / 60_000;
      expect(minutes).toBe(serviceById.get(appt.serviceId)?.durationMinutes);
    }
  });

  it('never overlaps two appointments of the same business', () => {
    for (const business of data.businesses) {
      const appts = data.appointments
        .filter((a) => a.businessId === business.id)
        .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

      for (let i = 1; i < appts.length; i++) {
        expect(appts[i]!.startTime.getTime()).toBeGreaterThanOrEqual(appts[i - 1]!.endTime.getTime());
      }
    }
  });

  it('mixes past and upcoming appointments relative to now', () => {
    const past = data.appointments.filter((a) => a.startTime < NOW);
    const upcoming = data.appointments.filter((a) => a.startTime > NOW);

    expect(past).toHaveLength(80);
    expect(upcoming).toHaveLength(120);
    expect(past.every((a) => a.status !== 'Pending')).toBe(true);
  });

  it('includes every status among upcoming appointments', () => {
    const statuses = new Set(data.appointments.filter((a) => a.startTime > NOW).map((a) => a.status));

    expect(statuses).toEqual(new Set(['Pending', 'Confirmed', 'Cancelled']));
  });

  it('is deterministic for the same seed and date', () => {
    const again = buildSeedData({ now: NOW, newId: sequentialIds() });

    expect(again).toEqual(data);
  });
});
