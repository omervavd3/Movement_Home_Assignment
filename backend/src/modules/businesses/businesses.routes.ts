import { Router } from 'express';
import { currentUser } from '../../common/middleware/auth';
import type { BusinessService } from './businesses.service';
import { businessIdParamsSchema, listBusinessesQuerySchema } from './businesses.schemas';

/**
 * Routes + controllers for /api/businesses. Mounted after authenticate, so
 * every route here needs a valid token.
 */
export function createBusinessesRouter(deps: { businessService: BusinessService }): Router {
  const { businessService } = deps;
  const router = Router();

  // Any role.
  router.get('/', async (req, res) => {
    const query = listBusinessesQuerySchema.parse(req.query);
    res.json(await businessService.listBusinesses(query));
  });

  // Any role.
  router.get('/:id/services', async (req, res) => {
    const { id } = businessIdParamsSchema.parse(req.params);
    res.json(await businessService.listServices(id));
  });

  // Owner of this business only. That needs the business's owner from the
  // database, so the check lives in the service (403 for everyone else).
  router.get('/:id/summary', async (req, res) => {
    const { id } = businessIdParamsSchema.parse(req.params);
    res.json(await businessService.getSummary(currentUser(req), id));
  });

  return router;
}
