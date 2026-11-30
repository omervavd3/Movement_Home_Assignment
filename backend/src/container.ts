import type { Env } from './config/env';
import { createLogger, type Logger } from './common/logger';
import { createDb, type Db } from './infra/db';

/**
 * Everything the app needs, built in one place. Later parts add repositories,
 * services and controllers here, each receiving its dependencies explicitly.
 */
export interface Container {
  env: Env;
  logger: Logger;
  db: Db;
}

/**
 * Composition root: the only place that creates long-lived objects.
 * Creating the DB client here (and nowhere else) guarantees one connection
 * pool per process, shared by every request through injected repositories.
 */
export function buildContainer(env: Env): Container {
  const logger = createLogger(env);
  const db = createDb({ env, logger });
  return { env, logger, db };
}

/** Releases resources held by the container: closes the DB connection pool. */
export async function disposeContainer(container: Container): Promise<void> {
  await container.db.$disconnect();
}
