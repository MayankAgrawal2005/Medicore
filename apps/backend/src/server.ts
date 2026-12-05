import { createApp } from './app';
import { getEnv } from './config/env';
import { disconnectPrisma } from './config/prisma';
import { logError, logInfo } from './utils/logger';
import { startEmbeddedWorker } from './workers/worker';

function startServer() {
  const env = getEnv();
  const app = createApp();

  const server = app.listen(env.PORT, '0.0.0.0', () => {
    logInfo('MediCore backend server listening', { port: env.PORT, host: '0.0.0.0', nodeEnv: env.NODE_ENV });
  });

  const stopEmbeddedWorker =
    process.env.ENABLE_EMBEDDED_WORKER === 'true' ? startEmbeddedWorker() : null;

  const shutdown = async (signal: string) => {
    logInfo('Graceful shutdown initiated', { signal });
    server.close(async () => {
      try {
        if (stopEmbeddedWorker) await stopEmbeddedWorker();
        await disconnectPrisma();
        logInfo('Database disconnected cleanly');
        process.exit(0);
      } catch (err) {
        logError('Error during shutdown', {
          errorName: err instanceof Error ? err.name : 'UnknownError'
        });
        process.exit(1);
      }
    });

    setTimeout(() => {
      logError('Forced shutdown after timeout');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer();
