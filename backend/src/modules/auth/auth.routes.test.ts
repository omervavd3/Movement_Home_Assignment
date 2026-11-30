import request from 'supertest';
import { buildTestApp } from '../../test-utils/test-app';
import { createFakeHasher, createFakeTokenService, createInMemoryUserRepository } from '../../test-utils/fakes';
import { createAuthenticate } from '../../common/middleware/auth';
import { createLoginRateLimit } from '../../common/middleware/login-rate-limit';
import { createAuthService } from './auth.service';
import { createAuthRouter } from './auth.routes';

/** Real router, service and middleware; only the repository, hasher and tokens are fakes. */
function setup({ rateLimitMax = 5 } = {}) {
  const tokens = createFakeTokenService();
  const service = createAuthService({
    users: createInMemoryUserRepository([
      { id: 'user-1', email: 'dana@example.com', passwordHash: 'hashed:CorrectPass1', fullName: 'Dana', role: 'BusinessOwner' },
    ]),
    hasher: createFakeHasher(),
    tokens,
  });
  return buildTestApp((app) => {
    app.use(
      '/api/auth',
      createAuthRouter({
        authService: service,
        authenticate: createAuthenticate({ tokens }),
        loginRateLimit: createLoginRateLimit({ max: rateLimitMax, windowMs: 60_000 }),
      }),
    );
  });
}

describe('POST /api/auth/register', () => {
  const valid = { email: '  Tom@Example.com ', password: 'Secret123', fullName: 'Tom Shapiro', role: 'Client' };

  it('creates a user: 201 with the DTO and a normalized email', async () => {
    const { app } = setup();

    const res = await request(app).post('/api/auth/register').send(valid);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(String), email: 'tom@example.com', fullName: 'Tom Shapiro', role: 'Client' });
  });

  it('returns 409 for a taken email (case-insensitive)', async () => {
    const { app } = setup();

    const res = await request(app).post('/api/auth/register').send({ ...valid, email: 'DANA@example.com' });

    expect(res.status).toBe(409);
  });

  it('returns 400 with field errors for invalid input', async () => {
    const { app } = setup();

    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'not-an-email', password: 'short', fullName: '', role: 'Admin' });

    expect(res.status).toBe(400);
    const fields = (res.body.errors as { path: string }[]).map((e) => e.path).sort();
    expect(fields).toEqual(['email', 'fullName', 'password', 'role']);
  });

  it('returns 400 for a password over bcrypt’s 72-byte limit', async () => {
    const { app } = setup();

    const res = await request(app).post('/api/auth/register').send({ ...valid, password: 'x'.repeat(73) });

    expect(res.status).toBe(400);
  });

  it('ignores fields the client is not allowed to set', async () => {
    const { app } = setup();

    const res = await request(app).post('/api/auth/register').send({ ...valid, id: 'chosen-id', passwordHash: 'x' });

    expect(res.status).toBe(201);
    expect(res.body.id).not.toBe('chosen-id');
  });
});

describe('POST /api/auth/login', () => {
  it('returns a token for valid credentials', async () => {
    const { app } = setup();

    const res = await request(app).post('/api/auth/login').send({ email: 'dana@example.com', password: 'CorrectPass1' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ accessToken: 'token:user-1:BusinessOwner', tokenType: 'Bearer', expiresIn: 3600 });
  });

  it('returns 401 for a wrong password', async () => {
    const { app } = setup();

    const res = await request(app).post('/api/auth/login').send({ email: 'dana@example.com', password: 'nope' });

    expect(res.status).toBe(401);
    expect(res.body.detail).toBe('Invalid email or password');
  });

  it('returns 429 after too many failed attempts, as Problem Details', async () => {
    const { app } = setup({ rateLimitMax: 3 });
    const attempt = () => request(app).post('/api/auth/login').send({ email: 'dana@example.com', password: 'nope' });

    for (let i = 0; i < 3; i++) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();

    expect(blocked.status).toBe(429);
    expect(blocked.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('does not count successful logins toward the limit', async () => {
    const { app } = setup({ rateLimitMax: 2 });
    const ok = () => request(app).post('/api/auth/login').send({ email: 'dana@example.com', password: 'CorrectPass1' });

    for (let i = 0; i < 5; i++) expect((await ok()).status).toBe(200);
  });
});

describe('GET /api/auth/me', () => {
  it('returns 401 without a token', async () => {
    const { app } = setup();

    expect((await request(app).get('/api/auth/me')).status).toBe(401);
  });

  it('returns the caller’s profile with a token', async () => {
    const { app } = setup();

    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer token:user-1:BusinessOwner');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: 'user-1', email: 'dana@example.com' });
  });
});
