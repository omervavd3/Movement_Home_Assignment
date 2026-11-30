import type { Server } from 'node:http';
import { loadEnv } from './config/env';
import { buildContainer, disposeContainer } from './container';
import { createApp } from './app';
import { verifyDbConnection } from './infra/db';

const SHUTDOWN_TIMEOUT_MS = 10_000;

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

async function main(): Promise<void> {
  let env;
  try {
    env = loadEnv();
  } catch (err) {
    // The logger depends on config, so report config errors directly.
    console.error((err as Error).message);
    process.exit(1);
  }

  const container = buildContainer(env);
  const { logger } = container;

  // Safety nets: these should never fire. If they do, log and exit, because
  // the process may be in an unknown state; the orchestrator restarts it.
  process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'Unhandled promise rejection');
    process.exit(1);
  });
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception');
    process.exit(1);
  });

  // Fail at boot, not on the first request, if the database is unreachable.
  try {
    await verifyDbConnection(container.db);
    logger.info({ poolMax: env.DB_POOL_MAX }, 'Database connection verified');
  } catch (err) {
    logger.fatal({ err }, 'Cannot connect to the database');
    await disposeContainer(container).catch(() => undefined);
    process.exit(1);
  }

  const app = createApp(container);
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'BookIt API listening');
  });

  let shuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down');

    const forceExit = setTimeout(() => {
      logger.error('Graceful shutdown timed out, forcing exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    try {
      await closeServer(server); // stop accepting connections, let in-flight requests finish
      await disposeContainer(container); // then release the DB pool
      logger.info('Shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'Error during shutdown');
      process.exit(1);
    }
  };

  process.on('SIGTERM', (signal) => void shutdown(signal));
  process.on('SIGINT', (signal) => void shutdown(signal));
}

void main();
