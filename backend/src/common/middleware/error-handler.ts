import { STATUS_CODES } from 'node:http';
import type { ErrorRequestHandler, Request } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../errors/app-error';
import type { Logger } from '../logger';

/** RFC 9457 Problem Details body. */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  correlationId?: string;
  errors?: unknown;
}

const GENERIC_500_DETAIL = 'An unexpected error occurred. Please try again later.';

/** Errors created by Express's JSON body parser (they carry a `type` and `status`). */
interface BodyParserError {
  type: string;
  status: number;
  expose: boolean;
}

function isBodyParserError(err: unknown): err is BodyParserError {
  return (
    typeof err === 'object' &&
    err !== null &&
    typeof (err as BodyParserError).type === 'string' &&
    typeof (err as BodyParserError).status === 'number' &&
    (err as BodyParserError).expose === true
  );
}

function problem(req: Request, status: number, detail: string, errors?: unknown): ProblemDetails {
  return {
    type: 'about:blank',
    title: STATUS_CODES[status] ?? 'Error',
    status,
    detail,
    instance: req.originalUrl.split('?')[0] ?? req.originalUrl,
    correlationId: req.correlationId,
    ...(errors === undefined ? {} : { errors }),
  };
}

/** Converts any thrown value into a client-safe Problem Details response. */
function toProblem(err: unknown, req: Request): ProblemDetails {
  if (err instanceof AppError) {
    return problem(req, err.status, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const errors = err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
    return problem(req, 400, 'Request validation failed', errors);
  }

  if (isBodyParserError(err)) {
    const detail = err.type === 'entity.parse.failed' ? 'Request body is not valid JSON' : (STATUS_CODES[err.status] ?? 'Bad request');
    return problem(req, err.status, detail);
  }

  return problem(req, 500, GENERIC_500_DETAIL);
}

/**
 * Global error handler. Register it LAST, after all routes.
 *
 * Express 5 forwards both synchronous throws and rejected promises from async
 * handlers here, so no per-route try/catch or wrapper is needed.
 *
 * The client only ever receives Problem Details JSON; 5xx responses use a fixed
 * generic message. The full error, with stack trace, is logged server-side
 * with the request's correlation ID.
 */
export function createErrorHandler({ logger }: { logger: Logger }): ErrorRequestHandler {
  return (err, req, res, next) => {
    // If streaming already started we can't send a new response; let Express close it.
    if (res.headersSent) {
      next(err);
      return;
    }

    const body = toProblem(err, req);
    const log = req.log ?? logger;

    if (body.status >= 500) {
      log.error({ err }, 'Unhandled error');
    } else {
      log.debug({ err: { name: (err as Error)?.name, message: (err as Error)?.message } }, 'Request rejected');
    }

    // RFC 6750: a 401 tells the client which authentication scheme to use.
    if (body.status === 401) res.setHeader('WWW-Authenticate', 'Bearer');

    res.status(body.status).type('application/problem+json').json(body);
  };
}
