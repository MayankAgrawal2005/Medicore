import { createApp } from './app';
import { getEnv } from './config/env';
import { disconnectPrisma } from './config/prisma';
import { logError, logInfo } from './utils/logger';

function startServer() {
  const env = getEnv();
  const app = createApp();

  const server = app.listen(env.PORT, () => {
    logInfo('MediCore backend server listening', { port: env.PORT, nodeEnv: env.NODE_ENV });
  });

  const shutdown = async (signal: string) => {
    logInfo('Graceful shutdown initiated', { signal });
    server.close(async () => {
      try {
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
