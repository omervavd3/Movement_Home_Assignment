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

/**
 * GET /api/businesses?page=1&pageSize=20&category=Barber&search=cut
 * All optional. category and search combine with AND.
 */
export const listBusinessesQuerySchema = z.object({
  ...paginationQuery,
  /** Exact category match, case-insensitive. */
  category: optionalText(50),
  /** Free text, matched anywhere in the business name, case-insensitive. */
  search: optionalText(100),
});

/** A business id in the URL must be a UUID; anything else is a 400, not a database error. */
export const businessIdParamsSchema = z.object({
  id: z.uuid('must be a valid UUID'),
});
