import type { AppointmentRecord, AppointmentStatus } from './appointments.repository';

/** What clients see of an appointment, with the names needed to display it. */
export interface AppointmentDto {
  id: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  service: { id: string; name: string; price: number };
  business: { id: string; name: string };
  client: { id: string; fullName: string };
}

export function toAppointmentDto(a: AppointmentRecord): AppointmentDto {
  return {
    id: a.id,
    startTime: a.startTime.toISOString(),
    endTime: a.endTime.toISOString(),
    status: a.status,
    service: { id: a.serviceId, name: a.serviceName, price: a.price },
    business: { id: a.businessId, name: a.businessName },
    client: { id: a.clientId, fullName: a.clientName },
  };
}
