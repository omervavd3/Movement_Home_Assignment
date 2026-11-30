import pino, { type Logger } from 'pino';
import type { Env } from '../config/env';

export type { Logger };

/**
 * Paths that must never reach the logs. Applies to every log line, including
 * child loggers and serialized request objects.
 */
const REDACT_PATHS = [
  'password',
  'passwordHash',
  'token',
  '*.password',
  '*.passwordHash',
  '*.token',
  'req.headers.authorization',
  'req.headers.cookie',
];

/**
 * Creates the application logger. Called once from the composition root and
 * passed to whatever needs it, rather than imported as a module-level singleton.
 * Development gets human-readable output; everything else gets JSON lines.
 */
export function createLogger(env: Pick<Env, 'NODE_ENV' | 'LOG_LEVEL'>): Logger {
  return pino({
    level: env.LOG_LEVEL,
    base: { service: 'bookit-api' },
    redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
    timestamp: pino.stdTimeFunctions.isoTime,
    ...(env.NODE_ENV === 'development'
      ? { transport: { target: 'pino-pretty', options: { translateTime: 'SYS:HH:MM:ss.l' } } }
      : {}),
  });
}
