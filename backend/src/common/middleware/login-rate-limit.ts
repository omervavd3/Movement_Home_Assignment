import { rateLimit } from 'express-rate-limit';
import type { RequestHandler } from 'express';
import { TooManyRequestsError } from '../errors/app-error';

/**
 * Brute-force protection for POST /api/auth/login.
 *
 * - Counts only FAILED attempts (status >= 400) per client IP, so a user who
 *   logs in successfully never gets locked out.
 * - When exceeded: 429 as Problem Details (through the global error handler)
 *   plus standard `RateLimit` and `Retry-After` headers.
 *
 * Counters live in memory, which is correct for a single instance. With
 * several API instances, a shared store (e.g. Redis) would be plugged in here.
 */
export function createLoginRateLimit(config: { max: number; windowMs: number }): RequestHandler {
  return rateLimit({
    windowMs: config.windowMs,
    limit: config.max,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, _res, next) => {
      req.log.warn({ path: req.path }, 'Login rate limit exceeded');
      next(new TooManyRequestsError('Too many failed login attempts, please try again later'));
    },
  });
}
