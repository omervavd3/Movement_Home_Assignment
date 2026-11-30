import { z } from 'zod';

export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 20;

/**
 * Offset pagination query params, shared by list endpoints:
 *   ?page=2&pageSize=20   (page is 1-based)
 * Query strings are text, so values are coerced to numbers and validated.
 */
export const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
};

export interface PageRequest {
  page: number;
  pageSize: number;
}

/** Response shape for every paginated list. */
export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  /** Number of matching rows across ALL pages, not just this one. */
  total: number;
  totalPages: number;
}

export function toPage<T>(items: T[], total: number, { page, pageSize }: PageRequest): Page<T> {
  return { items, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}

/** Rows to skip for a 1-based page. */
export function offsetOf({ page, pageSize }: PageRequest): number {
  return (page - 1) * pageSize;
}
