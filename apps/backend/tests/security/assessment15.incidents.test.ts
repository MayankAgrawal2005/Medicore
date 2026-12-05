import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { resetEnvCache } from '../../src/config/env';
import { disconnectPrisma, getPrisma } from '../../src/config/prisma';
import { getTestPrisma, closeTestPrisma } from '../setup/testDb';

describe('Assessment 15 – Incident 4: Database Connectivity Outage & Recovery', () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    if (process.env.TEST_DATABASE_URL) {
      process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    }
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-minimum-32-characters-long-inc15';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-minimum-32-characters-long-inc15';
    process.env.RATE_LIMIT_ENABLED = 'false';
    resetEnvCache();
    await disconnectPrisma();
    getTestPrisma();
    app = createApp();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await disconnectPrisma();
    await closeTestPrisma();
  });

  it('returns 503 sanitized error during DB outage and recovers to 200 when DB is restored', async () => {
    const prisma = getPrisma();
    const origQueryRaw = prisma.$queryRaw.bind(prisma);
    const spy = vi
      .spyOn(prisma, '$queryRaw')
      .mockRejectedValueOnce(
        new Error('connect ECONNREFUSED postgresql://user:secret_password@db.internal:5432/postgres')
      )
      .mockImplementation((...args: Parameters<typeof origQueryRaw>) => origQueryRaw(...args));

    const outageRes = await request(app).get('/api/v1/ready');
    expect(outageRes.status).toBe(503);
    expect(outageRes.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(outageRes.body.error.message).toBe('Database connection unavailable');
    expect(JSON.stringify(outageRes.body)).not.toContain('secret_password');
    expect(JSON.stringify(outageRes.body)).not.toContain('ECONNREFUSED');

    const recoveredRes = await request(app).get('/api/v1/ready');
    expect(recoveredRes.status).toBe(200);
    expect(recoveredRes.body.data.status).toBe('ready');
    expect(recoveredRes.body.data.database).toBe('connected');
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
