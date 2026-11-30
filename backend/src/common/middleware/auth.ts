import type { Request, RequestHandler } from 'express';
import { ForbiddenError, UnauthorizedError } from '../errors/app-error';
import type { AuthUser, Role } from '../auth/roles';
import type { TokenService } from '../auth/token-service';

const BEARER = /^Bearer\s+(\S+)$/i;

/**
 * Requires a valid `Authorization: Bearer <token>` header → otherwise 401.
 * On success the caller's identity is available as `req.user`.
 *
 * Stateless: the token is verified with the secret, no database lookup.
 */
export function createAuthenticate({ tokens }: { tokens: TokenService }): RequestHandler {
  return async (req, _res, next) => {
    const token = BEARER.exec(req.get('Authorization') ?? '')?.[1];
    if (!token) throw new UnauthorizedError('Missing or malformed Authorization header');

    req.user = await tokens.verify(token); // rejects with a 401 if invalid or expired
    next();
  };
}

/**
 * Role check, placed after authenticate:
 *   router.post('/', authorize('Client'), handler)
 * Authenticated but wrong role → 403.
 *
 * Ownership rules ("only the owner of THIS business") need data, so they live
 * in the services, not here.
 */
export function authorize(...allowed: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw new UnauthorizedError();
    if (!allowed.includes(req.user.role)) {
      throw new ForbiddenError(`This action requires the ${allowed.join(' or ')} role`);
    }
    next();
  };
}

/**
 * Returns the authenticated caller. For use in handlers behind authenticate;
 * throws 401 if the route was wired without it.
 */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw new UnauthorizedError();
  return req.user;
}
