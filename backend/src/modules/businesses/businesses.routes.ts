import { Router } from 'express';
import type { BusinessService } from './businesses.service';
import { businessIdParamsSchema, listBusinessesQuerySchema } from './businesses.schemas';

/**
 * Routes + controllers for /api/businesses. Mounted after authenticate, so
 * every route here needs a valid token; any role may use them.
 */
export function createBusinessesRouter(deps: { businessService: BusinessService }): Router {
  const { businessService } = deps;
  const router = Router();

  router.get('/', async (req, res) => {
    const query = listBusinessesQuerySchema.parse(req.query);
    res.json(await businessService.listBusinesses(query));
  });

  router.get('/:id/services', async (req, res) => {
    const { id } = businessIdParamsSchema.parse(req.params);
    res.json(await businessService.listServices(id));
  });

  return router;
}
