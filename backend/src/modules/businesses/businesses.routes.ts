import { Router } from 'express';
import { currentUser } from '../../common/middleware/auth';
import type { BusinessService } from './businesses.service';
import { businessIdParamsSchema, listBusinessesQuerySchema } from './businesses.schemas';

/** /api/businesses (behind authenticate; any role unless noted). */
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

  // Owner of this business only: that needs data, so the service checks it (403).
  router.get('/:id/summary', async (req, res) => {
    const { id } = businessIdParamsSchema.parse(req.params);
    res.json(await businessService.getSummary(currentUser(req), id));
  });

  return router;
}
