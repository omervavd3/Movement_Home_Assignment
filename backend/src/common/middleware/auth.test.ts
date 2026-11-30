import request from 'supertest';
import { createFakeTokenService } from '../../test-utils/fakes';
import { buildTestApp } from '../../test-utils/test-app';
import { authorize, createAuthenticate, currentUser } from './auth';

function setup() {
  const authenticate = createAuthenticate({ tokens: createFakeTokenService() });
  return buildTestApp((app) => {
    app.get('/me', authenticate, (req, res) => {
      res.json(currentUser(req));
    });
    app.get('/owners-only', authenticate, authorize('BusinessOwner'), (_req, res) => {
      res.json({ ok: true });
    });
    app.get('/no-auth-before-authorize', authorize('Client'), (_req, res) => {
      res.json({ ok: true });
    });
  });
}

describe('authenticate', () => {
  it('returns 401 with WWW-Authenticate when the header is missing', async () => {
    const { app } = setup();

    const res = await request(app).get('/me');

    expect(res.status).toBe(401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
    expect(res.body.detail).toBe('Missing or malformed Authorization header');
  });

  it.each(['token:user-1:Client', 'Basic dXNlcjpwYXNz', 'Bearer', 'Bearer a b'])(
    'returns 401 for a malformed header: %s',
    async (header) => {
      const { app } = setup();

      const res = await request(app).get('/me').set('Authorization', header);

      expect(res.status).toBe(401);
    },
  );

  it('returns 401 for an invalid token', async () => {
    const { app } = setup();

    const res = await request(app).get('/me').set('Authorization', 'Bearer forged');

    expect(res.status).toBe(401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
    expect(res.body.detail).toBe('Invalid or expired access token');
  });

  it('sets req.user from a valid token (case-insensitive "bearer")', async () => {
    const { app } = setup();

    const res = await request(app).get('/me').set('Authorization', 'bearer token:user-1:Client');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 'user-1', role: 'Client' });
  });
});

describe('authorize', () => {
  it('returns 403 for an authenticated user with the wrong role', async () => {
    const { app } = setup();

    const res = await request(app).get('/owners-only').set('Authorization', 'Bearer token:user-1:Client');

    expect(res.status).toBe(403);
    expect(res.body.detail).toBe('This action requires the BusinessOwner role');
  });

  it('lets the right role through', async () => {
    const { app } = setup();

    const res = await request(app).get('/owners-only').set('Authorization', 'Bearer token:user-2:BusinessOwner');

    expect(res.status).toBe(200);
  });

  it('returns 401, not 403, if used without authenticate', async () => {
    const { app } = setup();

    const res = await request(app).get('/no-auth-before-authorize');

    expect(res.status).toBe(401);
  });
});
