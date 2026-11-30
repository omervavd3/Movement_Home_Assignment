import { randomUUID } from 'node:crypto';
import { AppointmentStatus, Role } from '../generated/prisma/enums';

/**
 * Pure, deterministic builder for the sample data. No database access here,
 * so the shape of the data (counts, no overlaps, valid times) is unit tested.
 *
 * Totals: 10 users (5 owners, 5 clients), 20 businesses, 50 services,
 * 200 appointments (80 past, 120 upcoming).
 */

/** Every seeded user logs in with this password (documented in the README). */
export const SEED_PASSWORD = 'BookIt123!';

const OWNERS = ['Dana Cohen', 'Yossi Levi', 'Noa Mizrahi', 'Avi Peretz', 'Maya Friedman'];
const CLIENTS = ['Tom Shapiro', 'Shira Katz', 'Eitan Ben-David', 'Lior Azulay', 'Roni Goldberg'];

interface ServiceTemplate {
  name: string;
  durationMinutes: number;
  price: number;
}

const CATALOG: Record<string, { businesses: string[]; services: ServiceTemplate[] }> = {
  Barber: {
    businesses: ['Sharp Cuts', "The Gentlemen's Chair", 'Fade Factory', 'Old Town Barbers'],
    services: [
      { name: 'Haircut', durationMinutes: 30, price: 80 },
      { name: 'Beard Trim', durationMinutes: 20, price: 50 },
      { name: 'Haircut & Beard', durationMinutes: 45, price: 120 },
    ],
  },
  Physiotherapy: {
    businesses: ['MoveWell Physio', 'Back in Motion', 'Core Balance Clinic', 'Active Recovery Physio'],
    services: [
      { name: 'Initial Assessment', durationMinutes: 60, price: 350 },
      { name: 'Follow-up Session', durationMinutes: 45, price: 280 },
      { name: 'Sports Massage', durationMinutes: 30, price: 200 },
    ],
  },
  Tutoring: {
    businesses: ['BrightMinds Tutoring', 'Math Masters', 'Study Hub', 'Exam Ready Academy'],
    services: [
      { name: 'Math Lesson', durationMinutes: 60, price: 180 },
      { name: 'English Lesson', durationMinutes: 45, price: 150 },
      { name: 'Exam Preparation', durationMinutes: 90, price: 300 },
    ],
  },
  Beauty: {
    businesses: ['Glow Studio', 'Polished Nails & Spa', 'Pure Skin Clinic', 'Lash & Brow Bar'],
    services: [
      { name: 'Manicure', durationMinutes: 45, price: 120 },
      { name: 'Facial Treatment', durationMinutes: 60, price: 250 },
      { name: 'Eyebrow Shaping', durationMinutes: 20, price: 60 },
    ],
  },
  Fitness: {
    businesses: ['Peak Performance Gym', 'FitLab Studio', 'Iron Core Training', 'Balance Fitness'],
    services: [
      { name: 'Personal Training', durationMinutes: 60, price: 200 },
      { name: 'Fitness Assessment', durationMinutes: 45, price: 150 },
      { name: 'Nutrition Consultation', durationMinutes: 45, price: 220 },
    ],
  },
};

/**
 * Day offsets (relative to today, UTC) for each business's 10 appointments.
 * One appointment per business per day, so they can never overlap.
 * Past days are at least 2 days ago and future days at least tomorrow, so an
 * appointment is past or upcoming regardless of the hour it is booked at.
 */
const PAST_DAY_OFFSETS = [-2, -7, -12, -17];
const FUTURE_DAY_OFFSETS = [1, 3, 6, 9, 12, 15];

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;

export interface SeedUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

export interface SeedBusiness {
  id: string;
  name: string;
  category: string;
  ownerId: string;
}

export interface SeedService {
  id: string;
  businessId: string;
  name: string;
  durationMinutes: number;
  price: number;
}

export interface SeedAppointment {
  id: string;
  serviceId: string;
  businessId: string;
  clientId: string;
  startTime: Date;
  endTime: Date;
  status: AppointmentStatus;
}

export interface SeedData {
  users: SeedUser[];
  businesses: SeedBusiness[];
  services: SeedService[];
  appointments: SeedAppointment[];
}

/** Small seeded PRNG (mulberry32): same seed → same sequence on every run. */
function createRandom(seed: number) {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T;
  return { next, pick };
}

function emailFor(prefix: string, index: number): string {
  return `${prefix}${index + 1}@bookit.test`;
}

export function buildSeedData(options: { now: Date; seed?: number; newId?: () => string }): SeedData {
  const { now, seed = 42, newId = randomUUID } = options;
  const random = createRandom(seed);
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  const owners: SeedUser[] = OWNERS.map((fullName, i) => ({
    id: newId(),
    email: emailFor('owner', i),
    fullName,
    role: Role.BusinessOwner,
  }));
  const clients: SeedUser[] = CLIENTS.map((fullName, i) => ({
    id: newId(),
    email: emailFor('client', i),
    fullName,
    role: Role.Client,
  }));

  const businesses: SeedBusiness[] = [];
  const services: SeedService[] = [];
  const appointments: SeedAppointment[] = [];

  for (const [category, { businesses: names, services: templates }] of Object.entries(CATALOG)) {
    for (const name of names) {
      const index = businesses.length;
      // Owner i owns businesses i, i+5, i+10, i+15: one per category.
      const business: SeedBusiness = { id: newId(), name, category, ownerId: owners[index % owners.length]!.id };
      businesses.push(business);

      // Even-indexed businesses offer 3 services, odd ones 2: 10×3 + 10×2 = 50.
      const offered = templates.slice(0, index % 2 === 0 ? 3 : 2).map((t) => ({
        id: newId(),
        businessId: business.id,
        ...t,
      }));
      services.push(...offered);

      const dayOffsets = [
        ...PAST_DAY_OFFSETS.map((d) => d - (index % 3)),
        ...FUTURE_DAY_OFFSETS.map((d) => d + (index % 2)),
      ];

      for (const dayOffset of dayOffsets) {
        const service = random.pick(offered);
        const hour = 9 + Math.floor(random.next() * 8); // 09:00–16:xx UTC
        const minute = random.pick([0, 15, 30, 45]);
        const startTime = new Date(todayUtc + dayOffset * MS_PER_DAY + (hour * 60 + minute) * MS_PER_MINUTE);
        const endTime = new Date(startTime.getTime() + service.durationMinutes * MS_PER_MINUTE);

        const roll = random.next();
        const status =
          dayOffset < 0
            ? roll < 0.8
              ? AppointmentStatus.Confirmed
              : AppointmentStatus.Cancelled
            : roll < 0.5
              ? AppointmentStatus.Pending
              : roll < 0.85
                ? AppointmentStatus.Confirmed
                : AppointmentStatus.Cancelled;

        appointments.push({
          id: newId(),
          serviceId: service.id,
          businessId: business.id,
          clientId: random.pick(clients).id,
          startTime,
          endTime,
          status,
        });
      }
    }
  }

  return { users: [...owners, ...clients], businesses, services, appointments };
}
