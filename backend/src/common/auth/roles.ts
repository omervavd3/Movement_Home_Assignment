/**
 * Application roles. Defined here (not imported from the Prisma client) so
 * services and middleware don't depend on the ORM; the values match the
 * database enum exactly.
 */
export const ROLES = ['Client', 'BusinessOwner'] as const;
export type Role = (typeof ROLES)[number];

/** The caller's identity, taken from a verified access token. */
export interface AuthUser {
  id: string;
  role: Role;
}
