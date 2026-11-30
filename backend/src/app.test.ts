import request from 'supertest';
import { createApp } from './app';
import { buildContainer } from './container';
import { loadEnv } from './config/env';

function testApp() {
  const env = loadEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'postgresql://postgres:bookit@localhost:5432/bookit',
    JWT_SECRET: 'x'.repeat(32),
  });
  return createApp(buildContainer(env));
}

describe('app', () => {
  it('GET /health returns ok with a correlation ID', async () => {
    const res = await request(testApp()).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-correlation-id']).toBeDefined();
  });

  it('does not advertise Express', async () => {
    const res = await request(testApp()).get('/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('returns Problem Details 404 for unknown routes outside /api', async () => {
    const res = await request(testApp()).get('/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  });

  it('requires a token for everything under /api except auth', async () => {
    const res = await request(testApp()).get('/api/does-not-exist');

    expect(res.status).toBe(401);
  });

  it('keeps register and login public', async () => {
    // Invalid body on purpose: a 400 (not 401) proves the route is reachable without a token.
    const res = await request(testApp()).post('/api/auth/register').send({});

    expect(res.status).toBe(400);
  });
});
