import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { Logger } from '../logger';

export const CORRELATION_HEADER = 'X-Correlation-Id';

/** Accept a caller's ID only if it is short and plain, so it can't inject junk into logs. */
const VALID_CORRELATION_ID = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * Must be registered first. For every request it:
 * - reuses a valid incoming X-Correlation-Id or generates a UUID,
 * - returns it in the X-Correlation-Id response header,
 * - attaches a child logger (`req.log`) so every later log line carries the ID,
 * - logs method, path, status code and duration when the response ends.
 */
export function createRequestLogger({ logger }: { logger: Logger }): RequestHandler {
  return (req, res, next) => {
    const incoming = req.get(CORRELATION_HEADER);
    const correlationId = incoming && VALID_CORRELATION_ID.test(incoming) ? incoming : randomUUID();

    req.correlationId = correlationId;
    req.log = logger.child({ correlationId });
    res.setHeader(CORRELATION_HEADER, correlationId);

    const start = process.hrtime.bigint();
    let logged = false;

    const logCompletion = (): void => {
      if (logged) return;
      logged = true;

      const entry = {
        method: req.method,
        path: req.originalUrl.split('?')[0],
        statusCode: res.statusCode,
        durationMs: Math.round(Number(process.hrtime.bigint() - start) / 1e5) / 10,
      };

      if (!res.writableFinished) {
        req.log.warn(entry, 'Request aborted before the response was sent');
      } else if (res.statusCode >= 500) {
        req.log.error(entry, 'Request completed');
      } else if (res.statusCode >= 400) {
        req.log.warn(entry, 'Request completed');
      } else {
        req.log.info(entry, 'Request completed');
      }
    };

    // 'finish' fires when the response is fully sent; 'close' also covers
    // clients that disconnect early. The flag makes sure we log once.
    res.on('finish', logCompletion);
    res.on('close', logCompletion);

    next();
  };
}
