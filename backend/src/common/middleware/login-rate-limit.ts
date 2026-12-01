import { rateLimit } from 'express-rate-limit';
import type { RequestHandler } from 'express';
import { TooManyRequestsError } from '../errors/app-error';

/**
 * Login brute-force protection: counts only FAILED attempts per IP, so a
 * successful login never locks anyone out. In-memory counters suit a single
 * instance; several instances would need a shared store (e.g. Redis).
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
