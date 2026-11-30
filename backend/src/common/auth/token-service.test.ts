import jwt from 'jsonwebtoken';
import { UnauthorizedError } from '../errors/app-error';
import { createJwtTokenService, durationToSeconds } from './token-service';

const SECRET = 'a'.repeat(32);
const tokens = createJwtTokenService({ secret: SECRET, expiresIn: '1h' });
const user = { id: 'user-1', role: 'Client' as const };
const claims = { subject: 'user-1', issuer: 'bookit-api', audience: 'bookit-api' };

describe('JWT token service', () => {
  it('issues a token that verifies back to the same user', async () => {
    const { accessToken, expiresIn } = await tokens.issue(user);

    expect(expiresIn).toBe(3600);
    await expect(tokens.verify(accessToken)).resolves.toEqual(user);
  });

  it('puts the user id in `sub` and the role in `role`', async () => {
    const { accessToken } = await tokens.issue(user);

    expect(jwt.decode(accessToken)).toMatchObject({ sub: 'user-1', role: 'Client', iss: 'bookit-api', aud: 'bookit-api' });
  });

  it.each([
    ['signed with another secret', () => jwt.sign({ role: 'Client' }, 'b'.repeat(32), claims)],
    ['expired', () => jwt.sign({ role: 'Client' }, SECRET, { ...claims, expiresIn: -10 })],
    ['unsigned (alg "none")', () => jwt.sign({ role: 'BusinessOwner' }, '', { ...claims, algorithm: 'none' })],
    ['carrying an unknown role', () => jwt.sign({ role: 'Admin' }, SECRET, claims)],
    ['not a JWT at all', () => 'not-a-jwt'],
  ])('rejects a token %s with a 401', async (_label, makeToken) => {
    const rejection = tokens.verify(makeToken());

    await expect(rejection).rejects.toThrow(UnauthorizedError);
    await expect(rejection).rejects.toMatchObject({ status: 401 });
  });

  it.each([
    ['30s', 30],
    ['15m', 900],
    ['1h', 3600],
    ['7d', 604_800],
  ])('converts %s to %i seconds', (duration, seconds) => {
    expect(durationToSeconds(duration)).toBe(seconds);
  });
});
