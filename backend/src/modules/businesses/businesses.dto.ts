import type { BusinessRecord, ServiceRecord, ServiceSummaryRecord } from './businesses.repository';

/** What clients see of a business. */
export interface BusinessDto {
  id: string;
  name: string;
  category: string;
}

/** What clients see of a bookable service. */
export interface ServiceDto {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
}

export function toBusinessDto(b: BusinessRecord): BusinessDto {
  return { id: b.id, name: b.name, category: b.category };
}

export function toServiceDto(s: ServiceRecord): ServiceDto {
  return { id: s.id, name: s.name, durationMinutes: s.durationMinutes, price: s.price };
}

/** GET /api/businesses/:id/summary: what the owner sees. */
export interface BusinessSummaryDto {
  businessId: string;
  businessName: string;
  services: ServiceSummaryRecord[];
}
