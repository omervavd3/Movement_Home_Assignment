import type { Role } from '../../common/auth/roles';
import type { UserRecord } from './users.repository';

/** What clients see of a user: never the password hash. */
export interface UserDto {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

export function toUserDto(user: UserRecord): UserDto {
  return { id: user.id, email: user.email, fullName: user.fullName, role: user.role };
}
