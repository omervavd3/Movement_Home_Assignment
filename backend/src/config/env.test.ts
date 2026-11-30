import { loadEnv } from './env';

const valid = {
  DATABASE_URL: 'postgresql://postgres:bookit@localhost:5432/bookit',
  JWT_SECRET: 'x'.repeat(32),
};

describe('loadEnv', () => {
  it('applies defaults for optional values', () => {
    const env = loadEnv(valid);

    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      DB_POOL_MAX: 10,
      JWT_EXPIRES_IN: '1h',
    });
  });

  it('coerces numeric strings', () => {
    const env = loadEnv({ ...valid, PORT: '8080', DB_POOL_MAX: '5' });

    expect(env.PORT).toBe(8080);
    expect(env.DB_POOL_MAX).toBe(5);
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => loadEnv({ JWT_SECRET: valid.JWT_SECRET })).toThrow(/DATABASE_URL/);
  });

  it('rejects a non-postgres DATABASE_URL', () => {
    expect(() => loadEnv({ ...valid, DATABASE_URL: 'mysql://localhost/db' })).toThrow(/DATABASE_URL/);
  });

  it('rejects a short JWT_SECRET', () => {
    expect(() => loadEnv({ ...valid, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('rejects a malformed JWT_EXPIRES_IN', () => {
    expect(() => loadEnv({ ...valid, JWT_EXPIRES_IN: 'one hour' })).toThrow(/JWT_EXPIRES_IN/);
  });
});
