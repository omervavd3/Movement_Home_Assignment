import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../common/errors/app-error';
import type { AuthUser } from '../../common/auth/roles';
import { toPage, type Page, type PageRequest } from '../../common/http/pagination';
import type { BusinessRepository } from '../businesses/businesses.repository';
import type {
  AppointmentFilters,
  AppointmentRepository,
  AppointmentScope,
  AppointmentStatus,
} from './appointments.repository';
import { toAppointmentDto, type AppointmentDto } from './appointments.dto';

export interface BookAppointmentInput {
  serviceId: string;
  startTime: Date;
}

export type ListAppointmentsInput = PageRequest & AppointmentFilters;

export interface AppointmentService {
  book(user: AuthUser, input: BookAppointmentInput): Promise<AppointmentDto>;
  list(user: AuthUser, input: ListAppointmentsInput): Promise<Page<AppointmentDto>>;
  changeStatus(user: AuthUser, appointmentId: string, status: AppointmentStatus): Promise<AppointmentDto>;
}

/**
 * Who may move an appointment from one status to another.
 * Cancelled is final; nothing goes back to Pending.
 */
const ALLOWED_TRANSITIONS: Record<'owner' | 'client', Partial<Record<AppointmentStatus, AppointmentStatus[]>>> = {
  owner: { Pending: ['Confirmed', 'Cancelled'], Confirmed: ['Cancelled'] },
  client: { Pending: ['Cancelled'], Confirmed: ['Cancelled'] },
};

const MS_PER_MINUTE = 60_000;

export function createAppointmentService(deps: {
  appointments: AppointmentRepository;
  businesses: BusinessRepository;
  /** Injected so tests can control "now". */
  now?: () => Date;
}): AppointmentService {
  const { appointments, businesses, now = () => new Date() } = deps;

  return {
    async book(user, { serviceId, startTime }) {
      // The route also checks this; repeating it keeps the rule true when the
      // service is used without HTTP.
      if (user.role !== 'Client') throw new ForbiddenError('Only clients can book appointments');

      const service = await businesses.findServiceById(serviceId);
      if (!service) throw new NotFoundError('Service not found');

      if (startTime <= now()) throw new BadRequestError('startTime must be in the future');

      const created = await appointments.create({
        serviceId: service.id,
        businessId: service.businessId,
        clientId: user.id,
        startTime,
        endTime: new Date(startTime.getTime() + service.durationMinutes * MS_PER_MINUTE),
      });
      return toAppointmentDto(created);
    },

    async list(user, { page, pageSize, ...filters }) {
      // The caller only ever sees their own data, decided by the token's role.
      const scope: AppointmentScope = user.role === 'Client' ? { clientId: user.id } : { ownerId: user.id };
      const { items, total } = await appointments.list(scope, filters, { page, pageSize });
      return toPage(items.map(toAppointmentDto), total, { page, pageSize });
    },

    async changeStatus(user, appointmentId, status) {
      const appointment = await appointments.findById(appointmentId);
      if (!appointment) throw new NotFoundError('Appointment not found');

      const actor =
        appointment.businessOwnerId === user.id ? 'owner' : appointment.clientId === user.id ? 'client' : undefined;
      if (!actor) throw new ForbiddenError('This appointment is not yours');

      if (appointment.startTime <= now()) {
        throw new ConflictError('Past appointments can no longer be changed');
      }

      const from = appointment.status;
      if (!ALLOWED_TRANSITIONS[actor][from]?.includes(status)) {
        if (actor === 'client' && status === 'Confirmed') {
          throw new ForbiddenError('Only the business owner can confirm an appointment');
        }
        throw new ConflictError(`Cannot change a ${from} appointment to ${status}`);
      }

      const updated = await appointments.updateStatus(appointment.id, from, status);
      if (!updated) throw new ConflictError('The appointment was changed by someone else; reload and try again');
      return toAppointmentDto(updated);
    },
  };
}
