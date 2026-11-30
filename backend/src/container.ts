import type { Env } from './config/env';
import { createLogger, type Logger } from './common/logger';

/**
 * Everything the app needs, built in one place. Later parts add the Prisma
 * client, repositories, services and controllers here, each receiving its
 * dependencies explicitly.
 */
export interface Container {
  env: Env;
  logger: Logger;
}

/** Composition root: the only place that creates long-lived objects. */
export function buildContainer(env: Env): Container {
  const logger = createLogger(env);
  return { env, logger };
}

/** Releases resources held by the container (DB pool from part 3 on). */
export async function disposeContainer(_container: Container): Promise<void> {
  // Nothing to release yet.
}
