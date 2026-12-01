import jwt, { type JwtPayload } from 'jsonwebtoken';
import { UnauthorizedError } from '../errors/app-error';
import { ROLES, type AuthUser, type Role } from './roles';

export interface IssuedToken {
  accessToken: string;
  expiresIn: number; // seconds
}

/** Services depend on this interface, not on jsonwebtoken. */
export interface TokenService {
  issue(user: AuthUser): Promise<IssuedToken>;
  /** Rejects with a 401 for any invalid, expired or forged token. */
  verify(token: string): Promise<AuthUser>;
}

const ALGORITHM = 'HS256';
const ISSUER = 'bookit-api';
const AUDIENCE = 'bookit-api';
const UNIT_SECONDS = { s: 1, m: 60, h: 3600, d: 86_400 } as const;

/** '15m' → 900. The format is already validated by the env schema. */
export function durationToSeconds(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration);
  if (!match) throw new Error(`Invalid duration: ${duration}`);
  return Number(match[1]) * UNIT_SECONDS[match[2] as keyof typeof UNIT_SECONDS];
}

function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/**
 * HS256 JWTs with `sub` (user id) and `role` claims. jsonwebtoken's callback
 * API is wrapped in promises, so nothing synchronous runs in the request path.
 */
export function createJwtTokenService(config: { secret: string; expiresIn: string }): TokenService {
  const expiresInSeconds = durationToSeconds(config.expiresIn);

  return {
    issue: (user) =>
      new Promise((resolve, reject) => {
        jwt.sign(
          { role: user.role },
          config.secret,
          { algorithm: ALGORITHM, subject: user.id, expiresIn: expiresInSeconds, issuer: ISSUER, audience: AUDIENCE },
          (err, token) => (err || !token ? reject(err ?? new Error('Token signing failed')) : resolve({ accessToken: token, expiresIn: expiresInSeconds })),
        );
      }),

    verify: (token) =>
      new Promise((resolve, reject) => {
        jwt.verify(
          token,
          config.secret,
          // Pin the algorithm: never let the token's own header choose it (e.g. "none").
          { algorithms: [ALGORITHM], issuer: ISSUER, audience: AUDIENCE },
          (err, decoded) => {
            const payload = decoded as JwtPayload | undefined;
            // Bad signature, expired, wrong issuer/audience, or missing claims: all the same 401.
            if (err || typeof payload?.sub !== 'string' || !isRole(payload.role)) {
              reject(new UnauthorizedError('Invalid or expired access token'));
              return;
            }
            resolve({ id: payload.sub, role: payload.role });
          },
        );
      }),
  };
}
