import request from 'supertest';
import { LEVEL } from '../../test-utils/capture-logger';
import { buildTestApp } from '../../test-utils/test-app';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function setup() {
  return buildTestApp((app) => {
    app.get('/ok', (req, res) => {
      req.log.info('inside handler');
      res.json({ ok: true });
    });
    app.get('/boom', () => {
      throw new Error('boom');
    });
  });
}

describe('requestLogger', () => {
  describe('correlation ID', () => {
    it('generates a UUID when the caller sends none', async () => {
      const { app } = setup();

      const res = await request(app).get('/ok');

      expect(res.headers['x-correlation-id']).toMatch(UUID);
    });

    it('reuses a valid incoming ID', async () => {
      const { app } = setup();

      const res = await request(app).get('/ok').set('X-Correlation-Id', 'abc-123.trace_1');

      expect(res.headers['x-correlation-id']).toBe('abc-123.trace_1');
    });

    it('replaces an invalid incoming ID', async () => {
      const { app } = setup();

      const res = await request(app).get('/ok').set('X-Correlation-Id', 'bad id!{"x":1}');

      expect(res.headers['x-correlation-id']).toMatch(UUID);
    });

    it('is set on error responses too', async () => {
      const { app } = setup();

      const res = await request(app).get('/boom');

      expect(res.headers['x-correlation-id']).toMatch(UUID);
    });

    it('is attached to log lines written inside handlers', async () => {
      const { app, lines } = setup();

      const res = await request(app).get('/ok');

      const handlerLine = lines.find((l) => l.msg === 'inside handler');
      expect(handlerLine?.correlationId).toBe(res.headers['x-correlation-id']);
    });
  });

  describe('completion log', () => {
    it('logs method, path, status and duration once per request', async () => {
      const { app, lines } = setup();

      const res = await request(app).get('/ok?search=cut&page=2');

      const completed = lines.filter((l) => l.msg === 'Request completed');
      expect(completed).toHaveLength(1);
      expect(completed[0]).toMatchObject({
        level: LEVEL.info,
        method: 'GET',
        path: '/ok',
        statusCode: 200,
        durationMs: expect.any(Number),
        correlationId: res.headers['x-correlation-id'],
      });
    });

    it.each([
      ['/missing', 404, LEVEL.warn],
      ['/boom', 500, LEVEL.error],
    ])('logs %s (%i) at the matching level', async (path, status, level) => {
      const { app, lines } = setup();

      await request(app).get(path);

      const completed = lines.find((l) => l.msg === 'Request completed');
      expect(completed).toMatchObject({ statusCode: status, level });
    });
  });
});
