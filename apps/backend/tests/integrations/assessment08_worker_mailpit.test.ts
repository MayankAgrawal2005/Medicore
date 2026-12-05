import http from 'node:http';
import net from 'node:net';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient, OutboxStatus } from '@prisma/client';
import { resetEnvCache } from '../../src/config/env';
import { IntegrationsService } from '../../src/modules/integrations/integrations.service';

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  'postgresql://medicore_test:medicore_test_password@127.0.0.1:5433/medicore_test';

process.env.DATABASE_URL = TEST_DB_URL;

describe('Assessment 08 – Sandbox SMTP/SMS Delivery & Redis Outage Resilience', () => {
  const prisma = new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });
  let smtpServer: net.Server;
  let smsServer: http.Server;
  const receivedSmtp: string[] = [];
  const receivedSms: Array<Record<string, unknown>> = [];

  const origSmtpHost = process.env.SMTP_HOST;
  const origSmtpPort = process.env.SMTP_PORT;
  const origSmsUrl = process.env.SMS_SANDBOX_URL;
  const origSmsToken = process.env.SMS_SANDBOX_TOKEN;
  const origRedisUrl = process.env.REDIS_URL;

  beforeAll(async () => {
    await prisma.$connect();

    smtpServer = net.createServer((socket) => {
      let dataMode = false;
      let buffer = '';
      socket.write('220 medicore-mock-smtp ESMTP\r\n');
      socket.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        if (dataMode) {
          buffer += text;
          if (buffer.includes('\r\n.\r\n')) {
            receivedSmtp.push(buffer);
            dataMode = false;
            socket.write('250 2.0.0 OK queued\r\n');
          }
          return;
        }
        const upper = text.trim().toUpperCase();
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-medicore-mock-smtp\r\n250 OK\r\n');
        } else if (upper.startsWith('MAIL FROM') || upper.startsWith('RCPT TO')) {
          socket.write('250 2.1.0 OK\r\n');
        } else if (upper.startsWith('DATA')) {
          dataMode = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper.startsWith('QUIT')) {
          socket.write('221 Bye\r\n');
          socket.end();
        } else {
          socket.write('250 OK\r\n');
        }
      });
    });

    await new Promise<void>((resolve) => smtpServer.listen(11025, '127.0.0.1', resolve));

    smsServer = http.createServer((req, res) => {
      if (req.method === 'POST' && req.url === '/sms/send') {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          receivedSms.push(JSON.parse(body));
          res.writeHead(202, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'ACCEPTED', messageId: 'sms-mock-1' }));
        });
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => smsServer.listen(18083, '127.0.0.1', resolve));

    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = '11025';
    process.env.SMS_SANDBOX_URL = 'http://127.0.0.1:18083';
    process.env.SMS_SANDBOX_TOKEN = 'test-sms-token';
    resetEnvCache();
  });

  afterAll(async () => {
    process.env.SMTP_HOST = origSmtpHost;
    process.env.SMTP_PORT = origSmtpPort;
    process.env.SMS_SANDBOX_URL = origSmsUrl;
    process.env.SMS_SANDBOX_TOKEN = origSmsToken;
    process.env.REDIS_URL = origRedisUrl;
    resetEnvCache();
    await new Promise<void>((resolve) => smtpServer.close(() => resolve()));
    await new Promise<void>((resolve) => smsServer.close(() => resolve()));
    await prisma.$disconnect();
  });

  it('delivers synthetic email via SMTP and SMS via sandbox endpoint', async () => {
    const svc = new IntegrationsService(prisma);
    const res = await svc.sendSandboxNotifications({
      recipientEmail: 'patient.demo@medicore.local',
      recipientId: 'pat-demo-001',
      subject: 'Appointment Reminder (Synthetic)',
      bodyText: 'Your synthetic appointment is tomorrow at 10:00 IST.',
      idempotencyKey: `notif-test-${Date.now()}`
    });

    expect(res).toEqual({ emailSent: true, smsAccepted: true });
    expect(receivedSmtp.length).toBe(1);
    expect(receivedSmtp[0]).toContain('Appointment Reminder (Synthetic)');
    expect(receivedSms.length).toBe(1);
    expect(receivedSms[0].recipientId).toBe('pat-demo-001');
  });

  it('keeps OutboxEvent in PENDING when Redis is unreachable (outage resilience)', async () => {
    const key = `outbox-redis-down-${Date.now()}`;
    const evt = await prisma.outboxEvent.create({
      data: {
        aggregateType: 'Patient',
        aggregateId: 'pat-resilience-1',
        eventType: 'FHIR_EXPORT',
        payload: { integrationEventId: 'non-existent', resourceType: 'Patient', resourceId: 'pat-resilience-1' },
        idempotencyKey: key,
        status: OutboxStatus.PENDING
      }
    });

    process.env.REDIS_URL = 'redis://127.0.0.1:16399';
    resetEnvCache();

    const svc = new IntegrationsService(prisma);
    await svc.dispatchPendingOutbox().catch(() => undefined);

    const reloaded = await prisma.outboxEvent.findUnique({ where: { id: evt.id } });
    expect(reloaded?.status).toBe(OutboxStatus.PENDING);

    // Cleanup
    await prisma.outboxEvent.delete({ where: { id: evt.id } });
    process.env.REDIS_URL = origRedisUrl || 'redis://127.0.0.1:6379';
    resetEnvCache();
  });

  it('reports outbox and BullMQ worker stats cleanly', async () => {
    const svc = new IntegrationsService(prisma);
    const stats = await svc.getWorkerStats();
    expect(stats.outbox).toHaveProperty('pending');
    expect(stats.outbox).toHaveProperty('pending');
    expect(stats.outbox).toHaveProperty('processing');
    expect(stats.outbox).toHaveProperty('published');
    expect(stats.outbox).toHaveProperty('failed');
  });
});
