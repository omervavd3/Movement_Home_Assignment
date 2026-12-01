/** Same values as the database enum, defined here so services don't depend on Prisma. */
export const ROLES = ['Client', 'BusinessOwner'] as const;
export type Role = (typeof ROLES)[number];

/** The caller, from a verified access token. */
export interface AuthUser {
  id: string;
  role: Role;
}
