import { UserRole } from '@prisma/client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { resetEnvCache } from '../../src/config/env';
import { OrganizationService } from '../../src/modules/organization/organization.service';

describe('Gmail API HTTPS Email Integration (Mocked Transport)', () => {
  const actor = {
    userId: '00000000-0000-0000-0000-000000000001',
    role: UserRole.HOSPITAL_ADMIN,
    staffId: '00000000-0000-0000-0000-000000000002',
    patientId: null
  };

  const origEnv = {
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    EMAIL_EXTERNAL_ENABLED: process.env.EMAIL_EXTERNAL_ENABLED,
    FRONTEND_URL: process.env.FRONTEND_URL,
    GMAIL_USER: process.env.GMAIL_USER,
    GMAIL_CLIENT_ID: process.env.GMAIL_CLIENT_ID,
    GMAIL_CLIENT_SECRET: process.env.GMAIL_CLIENT_SECRET,
    GMAIL_REFRESH_TOKEN: process.env.GMAIL_REFRESH_TOKEN
  };

  function createMockPrisma() {
    const ops = {
      deletedTokens: 0,
      deletedProviders: 0,
      deletedStaff: 0,
      deletedUsers: 0,
      audits: [] as Array<{ action: string; reasonCode?: string }>,
      staffUpdates: [] as Array<{ inviteStatus?: string }>
    };

    const tx = {
      user: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'u-1',
          email: data.email,
          role: data.role,
          isActive: data.isActive
        })),
        deleteMany: vi.fn(async () => {
          ops.deletedUsers += 1;
          return { count: 1 };
        })
      },
      staff: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 's-1',
          userId: 'u-1',
          departmentId: data.departmentId,
          employeeCode: data.employeeCode,
          firstName: data.firstName,
          lastName: data.lastName,
          inviteStatus: data.inviteStatus,
          isActive: data.isActive
        })),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          ops.staffUpdates.push(data as { inviteStatus?: string });
          return { id: 's-1', ...data };
        }),
        deleteMany: vi.fn(async () => {
          ops.deletedStaff += 1;
          return { count: 1 };
        })
      },
      staffActivationToken: {
        create: vi.fn(async () => ({ id: 't-1' })),
        updateMany: vi.fn(async () => ({ count: 1 })),
        deleteMany: vi.fn(async () => {
          ops.deletedTokens += 1;
          return { count: 1 };
        })
      },
      provider: {
        create: vi.fn(async () => ({ id: 'p-1' })),
        deleteMany: vi.fn(async () => {
          ops.deletedProviders += 1;
          return { count: 1 };
        })
      },
      auditLog: {
        create: vi.fn(async ({ data }: { data: { action: string; reasonCode?: string } }) => {
          ops.audits.push(data);
          return { id: 'a-1', ...data };
        })
      }
    };

    const prisma = {
      user: { findUnique: vi.fn(async () => null) },
      staff: {
        findUnique: vi.fn(async (args?: { where?: { id?: string } }) =>
          args?.where?.id === 's-1'
            ? {
                id: 's-1',
                userId: 'u-1',
                firstName: 'Asha',
                lastName: 'Verma',
                isActive: false,
                inviteStatus: 'PENDING_ACTIVATION',
                user: { id: 'u-1', email: 'recipient.doctor@example.org', role: UserRole.DOCTOR, isActive: false },
                department: { name: 'Cardiology' }
              }
            : null
        ),
        update: tx.staff.update
      },
      provider: { findUnique: vi.fn(async () => null) },
      department: {
        findUnique: vi.fn(async () => ({ id: 'd-1', name: 'Cardiology', timezone: 'Asia/Kolkata' }))
      },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx))
    };

    return { prisma, ops };
  }

  function setGmailEnv(enabled = 'true') {
    process.env.EMAIL_PROVIDER = 'gmail_api';
    process.env.EMAIL_EXTERNAL_ENABLED = enabled;
    process.env.FRONTEND_URL = 'https://medicore-lemon-two.vercel.app';
    process.env.GMAIL_USER = 'sender@gmail.com';
    process.env.GMAIL_CLIENT_ID = 'mock-client-id';
    process.env.GMAIL_CLIENT_SECRET = 'mock-client-secret';
    process.env.GMAIL_REFRESH_TOKEN = 'mock-refresh-token';
    resetEnvCache();
  }

  beforeAll(() => {
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(() => {
    process.env.EMAIL_PROVIDER = origEnv.EMAIL_PROVIDER;
    process.env.EMAIL_EXTERNAL_ENABLED = origEnv.EMAIL_EXTERNAL_ENABLED;
    process.env.FRONTEND_URL = origEnv.FRONTEND_URL;
    process.env.GMAIL_USER = origEnv.GMAIL_USER;
    process.env.GMAIL_CLIENT_ID = origEnv.GMAIL_CLIENT_ID;
    process.env.GMAIL_CLIENT_SECRET = origEnv.GMAIL_CLIENT_SECRET;
    process.env.GMAIL_REFRESH_TOKEN = origEnv.GMAIL_REFRESH_TOKEN;
    resetEnvCache();
  });

  it('delivers staff invitation via Nodemailer MIME + Gmail OAuth + gmail.send and supports resend', async () => {
    setGmailEnv('true');
    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'mock-access-token', expires_in: 3600 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      if (u.includes('gmail.googleapis.com/gmail/v1/users/me/messages/send')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { raw?: string };
        const decodedMime = Buffer.from(body.raw ?? '', 'base64url')
          .toString('utf8')
          .replace(/=\r?\n/g, '')
          .replace(/=3D/g, '=');
        expect(decodedMime).toContain('recipient.doctor@example.org');
        expect(decodedMime).toContain('https://medicore-lemon-two.vercel.app/activate?token=');
        return new Response(JSON.stringify({ id: 'msg-123' }), { status: 200 });
      }
      throw new Error(`Unexpected fetch URL: ${u}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const { prisma } = createMockPrisma();
    const service = new OrganizationService(prisma as never);

    const created = await service.createStaff(
      actor,
      {
        email: 'recipient.doctor@example.org',
        role: UserRole.DOCTOR,
        departmentId: 'd-1',
        employeeCode: 'DOC-GM-1',
        firstName: 'Asha',
        lastName: 'Verma',
        licenseNumber: 'LIC-GM-1',
        specialty: 'Cardiology'
      },
      'req-1'
    );

    expect(created.emailDelivered).toBe(true);
    expect(created.staff.inviteStatus).toBe('PENDING_ACTIVATION');
    expect(created.user.isActive).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const resent = await service.resendStaffInvite(actor, 's-1', 'req-2');
    expect(resent.emailDelivered).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('rolls back staff creation with sanitized error when OAuth refresh token is expired (invalid_grant)', async () => {
    setGmailEnv('true');
    const fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url).includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      }
      throw new Error('Should not call gmail.send when OAuth fails');
    });
    vi.stubGlobal('fetch', fetchMock);

    const { prisma, ops } = createMockPrisma();
    const service = new OrganizationService(prisma as never);

    await expect(
      service.createStaff(
        actor,
        {
          email: 'expired.oauth@example.org',
          role: UserRole.DOCTOR,
          departmentId: 'd-1',
          employeeCode: 'DOC-GM-EXP',
          firstName: 'Expired',
          lastName: 'OAuth',
          licenseNumber: 'LIC-GM-EXP',
          specialty: 'Cardiology'
        },
        'req-3'
      )
    ).rejects.toThrow(/7-day limit in Testing mode.*rolled back/);

    expect(ops.deletedTokens).toBe(1);
    expect(ops.deletedProviders).toBe(1);
    expect(ops.deletedStaff).toBe(1);
    expect(ops.deletedUsers).toBe(1);
    expect(ops.audits.some((a) => a.action === 'STAFF_CREATE_ROLLED_BACK' && a.reasonCode === 'GMAIL_OAUTH_EXPIRED')).toBe(true);
  });

  it('blocks gmail_api when EMAIL_EXTERNAL_ENABLED=false and handles send timeout as DELIVERY_UNCERTAIN', async () => {
    setGmailEnv('false');
    const { prisma, ops } = createMockPrisma();
    const service = new OrganizationService(prisma as never);

    await expect(
      service.createStaff(
        actor,
        {
          email: 'blocked.gmail@example.org',
          role: UserRole.NURSE,
          departmentId: 'd-1',
          employeeCode: 'NUR-GM-BLK',
          firstName: 'Blocked',
          lastName: 'Nurse'
        },
        'req-4'
      )
    ).rejects.toThrow(/External email delivery is disabled/);
    expect(ops.deletedUsers).toBe(1);

    setGmailEnv('true');
    const timeoutErr = new Error('The operation timed out');
    timeoutErr.name = 'TimeoutError';
    const fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url).includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'mock-access-token' }), { status: 200 });
      }
      throw timeoutErr;
    });
    vi.stubGlobal('fetch', fetchMock);

    const { prisma: prisma2, ops: ops2 } = createMockPrisma();
    const service2 = new OrganizationService(prisma2 as never);
    const timeoutRes = await service2.createStaff(
      actor,
      {
        email: 'timeout.gmail@example.org',
        role: UserRole.NURSE,
        departmentId: 'd-1',
        employeeCode: 'NUR-GM-TMO',
        firstName: 'Timeout',
        lastName: 'Nurse'
      },
      'req-5'
    );

    expect(timeoutRes.deliveryUncertain).toBe(true);
    expect(timeoutRes.staff.inviteStatus).toBe('DELIVERY_UNCERTAIN');
    expect(timeoutRes.user.isActive).toBe(false);
    expect(ops2.staffUpdates.some((u) => u.inviteStatus === 'DELIVERY_UNCERTAIN')).toBe(true);
  });
});
