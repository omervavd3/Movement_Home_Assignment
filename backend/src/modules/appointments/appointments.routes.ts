import { Router } from 'express';
import { authorize, currentUser } from '../../common/middleware/auth';
import type { AppointmentService } from './appointments.service';
import {
  appointmentIdParamsSchema,
  createAppointmentSchema,
  listAppointmentsQuerySchema,
  updateStatusSchema,
} from './appointments.schemas';

/**
 * Routes + controllers for /api/appointments. Mounted after authenticate, so
 * every route needs a valid token. Which appointments a caller may see or
 * change is decided in the service, from the token's user id and role.
 */
export function createAppointmentsRouter(deps: { appointmentService: AppointmentService }): Router {
  const { appointmentService } = deps;
  const router = Router();

  router.post('/', authorize('Client'), async (req, res) => {
    const input = createAppointmentSchema.parse(req.body);
    const appointment = await appointmentService.book(currentUser(req), input);
    req.log.info({ appointmentId: appointment.id, businessId: appointment.business.id }, 'Appointment booked');
    res.status(201).json(appointment);
  });

  router.get('/', async (req, res) => {
    const query = listAppointmentsQuerySchema.parse(req.query);
    res.json(await appointmentService.list(currentUser(req), query));
  });

  router.patch('/:id/status', async (req, res) => {
    const { id } = appointmentIdParamsSchema.parse(req.params);
    const { status } = updateStatusSchema.parse(req.body);
    const appointment = await appointmentService.changeStatus(currentUser(req), id, status);
    req.log.info({ appointmentId: id, status }, 'Appointment status changed');
    res.json(appointment);
  });

  return router;
}
