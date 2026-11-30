import { ConflictError, UnauthorizedError } from '../../common/errors/app-error';
import { createFakeHasher, createFakeTokenService, createInMemoryUserRepository } from '../../test-utils/fakes';
import type { UserRecord } from '../users/users.repository';
import { createAuthService } from './auth.service';

const dana: UserRecord = {
  id: 'user-1',
  email: 'dana@example.com',
  passwordHash: 'hashed:CorrectPass1',
  fullName: 'Dana Cohen',
  role: 'BusinessOwner',
};

function setup(users: UserRecord[] = [dana]) {
  const repo = createInMemoryUserRepository(users);
  const hasher = createFakeHasher();
  const service = createAuthService({ users: repo, hasher, tokens: createFakeTokenService() });
  return { service, repo, hasher };
}

describe('AuthService', () => {
  describe('register', () => {
    it('creates the user with a hashed password and returns a DTO without the hash', async () => {
      const { service, repo } = setup([]);

      const user = await service.register({
        email: 'tom@example.com',
        password: 'Secret123',
        fullName: 'Tom Shapiro',
        role: 'Client',
      });

      expect(user).toEqual({ id: expect.any(String), email: 'tom@example.com', fullName: 'Tom Shapiro', role: 'Client' });
      expect(user).not.toHaveProperty('passwordHash');
      expect(repo.rows[0]?.passwordHash).toBe('hashed:Secret123');
    });

    it('rejects an email that is already registered with 409', async () => {
      const { service, hasher } = setup();

      await expect(
        service.register({ email: dana.email, password: 'whatever1', fullName: 'Someone', role: 'Client' }),
      ).rejects.toThrow(ConflictError);
      expect(hasher.hash).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    it('returns a bearer token and the user for correct credentials', async () => {
      const { service } = setup();

      const result = await service.login({ email: dana.email, password: 'CorrectPass1' });

      expect(result).toEqual({
        accessToken: 'token:user-1:BusinessOwner',
        tokenType: 'Bearer',
        expiresIn: 3600,
        user: { id: 'user-1', email: dana.email, fullName: 'Dana Cohen', role: 'BusinessOwner' },
      });
    });

    it('rejects a wrong password with 401', async () => {
      const { service } = setup();

      await expect(service.login({ email: dana.email, password: 'WrongPass1' })).rejects.toThrow(UnauthorizedError);
    });

    it('rejects an unknown email with the same 401 message as a wrong password', async () => {
      const { service } = setup();

      const unknown = service.login({ email: 'nobody@example.com', password: 'x' });
      const wrong = service.login({ email: dana.email, password: 'x' });

      await expect(unknown).rejects.toThrow('Invalid email or password');
      await expect(wrong).rejects.toThrow('Invalid email or password');
    });

    it('still runs a password check for an unknown email (no timing difference)', async () => {
      const { service, hasher } = setup();

      await expect(service.login({ email: 'nobody@example.com', password: 'x' })).rejects.toThrow();

      expect(hasher.verify).toHaveBeenCalledTimes(1);
    });
  });

  describe('getProfile', () => {
    it('returns the user DTO', async () => {
      const { service } = setup();

      await expect(service.getProfile('user-1')).resolves.toEqual({
        id: 'user-1',
        email: dana.email,
        fullName: 'Dana Cohen',
        role: 'BusinessOwner',
      });
    });

    it('rejects with 401 if the user no longer exists', async () => {
      const { service } = setup();

      await expect(service.getProfile('deleted-user')).rejects.toThrow(UnauthorizedError);
    });
  });
});
