import type { Logger } from 'pino';
import type { AuthUser } from '../common/auth/roles';

declare global {
  namespace Express {
    interface Request {
      /** Set by the request logger: incoming X-Correlation-Id or a new UUID. */
      correlationId: string;
      /** Per-request child logger; every line it writes carries the correlation ID. */
      log: Logger;
      /** Set by the authenticate middleware once the access token is verified. */
      user?: AuthUser;
    }
  }
}

export {};
