import { z } from 'zod';
import { paginationQuery } from '../../common/http/pagination';

/** Empty or whitespace-only values count as "not provided". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || undefined);

/** GET /api/businesses?page=1&pageSize=20&category=Barber&search=cut (all optional) */
export const listBusinessesQuerySchema = z.object({
  ...paginationQuery,
  category: optionalText(50),
  search: optionalText(100),
});

/** Must be a UUID: anything else is a 400 here, instead of a database error (500). */
export const businessIdParamsSchema = z.object({
  id: z.uuid('must be a valid UUID'),
});
