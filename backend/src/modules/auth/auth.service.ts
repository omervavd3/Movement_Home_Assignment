import { randomUUID } from 'node:crypto';
import { ConflictError, UnauthorizedError } from '../../common/errors/app-error';
import type { PasswordHasher } from '../../common/security/password-hasher';
import type { TokenService } from '../../common/auth/token-service';
import type { UserRepository } from '../users/users.repository';
import { toUserDto, type UserDto } from '../users/users.dto';
import type { LoginInput, RegisterInput } from './auth.schemas';

export interface LoginResult {
  accessToken: string;
  tokenType: 'Bearer';
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: UserDto;
}

export interface AuthService {
  register(input: RegisterInput): Promise<UserDto>;
  login(input: LoginInput): Promise<LoginResult>;
  getProfile(userId: string): Promise<UserDto>;
}

/** Same message for "no such email" and "wrong password", so it can't reveal which emails exist. */
const INVALID_CREDENTIALS = 'Invalid email or password';

export function createAuthService(deps: {
  users: UserRepository;
  hasher: PasswordHasher;
  tokens: TokenService;
}): AuthService {
  const { users, hasher, tokens } = deps;

  // A real bcrypt hash to compare against when the email doesn't exist, so
  // "unknown email" takes as long as "wrong password" (no timing leak).
  // Created on first use and reused.
  let dummyHash: Promise<string> | undefined;
  const getDummyHash = () => (dummyHash ??= hasher.hash(randomUUID()));

  return {
    async register(input) {
      if (await users.findByEmail(input.email)) {
        throw new ConflictError('Email is already registered');
      }
      const passwordHash = await hasher.hash(input.password);
      const user = await users.create({
        email: input.email,
        passwordHash,
        fullName: input.fullName,
        role: input.role,
      });
      return toUserDto(user);
    },

    async login(input) {
      const user = await users.findByEmail(input.email);
      if (!user) {
        await hasher.verify(input.password, await getDummyHash());
        throw new UnauthorizedError(INVALID_CREDENTIALS);
      }
      if (!(await hasher.verify(input.password, user.passwordHash))) {
        throw new UnauthorizedError(INVALID_CREDENTIALS);
      }

      const { accessToken, expiresIn } = await tokens.issue({ id: user.id, role: user.role });
      return { accessToken, tokenType: 'Bearer', expiresIn, user: toUserDto(user) };
    },

    async getProfile(userId) {
      const user = await users.findById(userId);
      // A valid token for a user that no longer exists.
      if (!user) throw new UnauthorizedError('User no longer exists');
      return toUserDto(user);
    },
  };
}
