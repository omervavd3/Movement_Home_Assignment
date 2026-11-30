import request from 'supertest';
import { z } from 'zod';
import { ConflictError, NotFoundError } from '../errors/app-error';
import { LEVEL } from '../../test-utils/capture-logger';
import { buildTestApp } from '../../test-utils/test-app';

function setup() {
  return buildTestApp((app) => {
    app.get('/sync-throw', () => {
      throw new Error('db password=hunter2 refused');
    });
    app.get('/async-throw', async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      throw new Error('async failure with internal detail');
    });
    app.get('/throw-string', () => {
      throw 'not even an Error';
    });
    app.get('/not-found', async () => {
      throw new NotFoundError('Business not found');
    });
    app.get('/conflict', async () => {
      throw new ConflictError('Slot already booked', { startTime: '2026-12-01T10:00:00Z' });
    });
    app.get('/zod', () => {
      z.object({ page: z.number().int() }).parse({ page: 'one' });
    });
    app.post('/echo', (req, res) => {
      res.json(req.body);
    });
  });
}

describe('errorHandler', () => {
  describe('unexpected errors → generic 500', () => {
    it.each([
      ['a synchronous throw', '/sync-throw'],
      ['a rejected promise in an async handler', '/async-throw'],
      ['a thrown non-Error value', '/throw-string'],
    ])('handles %s', async (_label, path) => {
      const { app } = setup();

      const res = await request(app).get(path);

      expect(res.status).toBe(500);
      expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(res.body).toEqual({
        type: 'about:blank',
        title: 'Internal Server Error',
        status: 500,
        detail: 'An unexpected error occurred. Please try again later.',
        instance: path,
        correlationId: res.headers['x-correlation-id'],
      });
    });

    it('never leaks the message or stack trace to the client', async () => {
      const { app } = setup();

      const res = await request(app).get('/sync-throw');

      expect(res.text).not.toContain('hunter2');
      expect(res.text).not.toContain('at ');
      expect(res.text).not.toContain('.ts');
    });

    it('logs the full error with stack and correlation ID server-side', async () => {
      const { app, lines } = setup();

      const res = await request(app).get('/async-throw');

      const errorLine = lines.find((l) => l.msg === 'Unhandled error');
      expect(errorLine).toBeDefined();
      expect(errorLine?.level).toBe(LEVEL.error);
      expect(errorLine?.correlationId).toBe(res.headers['x-correlation-id']);
      expect(errorLine?.err).toMatchObject({
        message: 'async failure with internal detail',
        stack: expect.stringContaining('Error: async failure'),
      });
    });
  });

  describe('expected errors → their own status', () => {
    it('maps an AppError to its status and message', async () => {
      const { app } = setup();

      const res = await request(app).get('/not-found');

      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ title: 'Not Found', status: 404, detail: 'Business not found' });
      expect(res.body.errors).toBeUndefined();
    });

    it('includes AppError details when provided', async () => {
      const { app } = setup();

      const res = await request(app).get('/conflict');

      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({
        detail: 'Slot already booked',
        errors: { startTime: '2026-12-01T10:00:00Z' },
      });
    });

    it('does not log expected errors as errors', async () => {
      const { app, lines } = setup();

      await request(app).get('/not-found');

      expect(lines.some((l) => l.msg === 'Unhandled error')).toBe(false);
    });

    it('maps a ZodError to 400 with field errors', async () => {
      const { app } = setup();

      const res = await request(app).get('/zod');

      expect(res.status).toBe(400);
      expect(res.body.detail).toBe('Request validation failed');
      expect(res.body.errors).toEqual([{ path: 'page', message: expect.any(String) }]);
    });

    it('maps malformed JSON to 400', async () => {
      const { app } = setup();

      const res = await request(app).post('/echo').set('Content-Type', 'application/json').send('{"broken":');

      expect(res.status).toBe(400);
      expect(res.body.detail).toBe('Request body is not valid JSON');
    });

    it('maps an oversized body to 413', async () => {
      const { app } = setup();

      const res = await request(app).post('/echo').send({ big: 'x'.repeat(2048) });

      expect(res.status).toBe(413);
      expect(res.body.status).toBe(413);
    });

    it('returns 404 Problem Details for an unknown route', async () => {
      const { app } = setup();

      const res = await request(app).get('/nope');

      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ status: 404, detail: 'Route GET /nope not found', instance: '/nope' });
    });
  });
});
