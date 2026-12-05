import { Worker } from 'bullmq';
import { getEnv } from '../config/env';
import { disconnectPrisma } from '../config/prisma';
import {
  integrationsService,
  QUEUE_FHIR_EXCHANGE,
  QUEUE_NOTIFICATIONS
} from '../modules/integrations/integrations.service';
import { logError, logInfo } from '../utils/logger';

export function startEmbeddedWorker() {
  const env = getEnv();
  const connection = { url: env.REDIS_URL, maxRetriesPerRequest: null };

  const fhirWorker = new Worker(
    QUEUE_FHIR_EXCHANGE,
    async (job) => {
      const { outboxEventId } = job.data as { outboxEventId: string };
      return integrationsService.processFhirOutboxEvent(outboxEventId);
    },
    { connection, concurrency: 2 }
  );

  const notifWorker = new Worker(
    QUEUE_NOTIFICATIONS,
    async (job) => {
      const data = job.data as {
        recipientEmail: string;
        recipientId: string;
        subject: string;
        bodyText: string;
        idempotencyKey: string;
      };
      return integrationsService.sendSandboxNotifications(data);
    },
    { connection, concurrency: 2 }
  );

  fhirWorker.on('failed', (job, err) => {
    logError('FHIR worker job failed', { jobId: job?.id, errorName: err.name });
  });

  notifWorker.on('failed', (job, err) => {
    logError('Notification worker job failed', { jobId: job?.id, errorName: err.name });
  });

  // Periodic transactional outbox dispatcher
  const timer = setInterval(() => {
    void integrationsService.dispatchPendingOutbox().catch((err) => {
      logError('Outbox dispatch error', {
        errorName: err instanceof Error ? err.name : 'UnknownError'
      });
    });
  }, 5000);

  logInfo('MediCore BullMQ worker started');

  return async () => {
    clearInterval(timer);
    await Promise.allSettled([fhirWorker.close(), notifWorker.close()]);
  };
}

if (require.main === module) {
  const stopWorkers = startEmbeddedWorker();
  const shutdown = async (signal: string) => {
    logInfo('Worker graceful shutdown initiated', { signal });
    await stopWorkers();
    await disconnectPrisma();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}
