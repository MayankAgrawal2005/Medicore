import {
  AppointmentStatus,
  AuditOutcome,
  CareAssignmentRole,
  PrismaClient,
  UserRole
} from '@prisma/client';
import * as argon2 from 'argon2';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { DateTime } from 'luxon';
import { getEnv } from '../../config/env';
import { getPrisma } from '../../config/prisma';
import { AuthenticatedUser } from '../../middleware/authenticate';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError
} from '../../utils/errors';
import {
  assertValidTimeZone,
  DEFAULT_HOSPITAL_TIMEZONE,
  parseTimeString
} from '../../utils/timezone';
import { auditService } from '../audit/audit.service';

export class OrganizationService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  // --------------------------------------------------------------------------
  // DEPARTMENTS
  // --------------------------------------------------------------------------
  async listDepartments(page: number, limit: number) {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.department.findMany({
        orderBy: { name: 'asc' },
        skip,
        take: limit
      }),
      this.prisma.department.count()
    ]);
    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async createDepartment(
    actor: AuthenticatedUser,
    input: { code: string; name: string; description?: string; timezone?: string },
    requestId: string
  ) {
    const tz = assertValidTimeZone(input.timezone ?? DEFAULT_HOSPITAL_TIMEZONE);
    const existing = await this.prisma.department.findFirst({
      where: { OR: [{ code: input.code.trim().toUpperCase() }, { name: input.name.trim() }] }
    });
    if (existing) {
      throw new ConflictError('Department code or name already exists');
    }

    return this.prisma.$transaction(async (tx) => {
      const dept = await tx.department.create({
        data: {
          code: input.code.trim().toUpperCase(),
          name: input.name.trim(),
          description: input.description?.trim(),
          timezone: tz
        }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'DEPARTMENT_CREATE',
          resourceType: 'DEPARTMENT',
          resourceId: dept.id,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: 'DEPARTMENT_CREATED'
        },
        { tx }
      );
      return dept;
    });
  }

  async updateDepartment(
    actor: AuthenticatedUser,
    id: string,
    input: { name?: string; description?: string; timezone?: string; isActive?: boolean },
    requestId: string
  ) {
    const existing = await this.prisma.department.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Department not found');

    const tz = input.timezone ? assertValidTimeZone(input.timezone) : undefined;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.department.update({
        where: { id },
        data: {
          name: input.name?.trim(),
          description: input.description?.trim(),
          timezone: tz,
          isActive: input.isActive
        }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'DEPARTMENT_UPDATE',
          resourceType: 'DEPARTMENT',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: 'DEPARTMENT_UPDATED'
        },
        { tx }
      );
      return updated;
    });
  }

  // --------------------------------------------------------------------------
  // STAFF
  // --------------------------------------------------------------------------
  async listStaff(page: number, limit: number, role?: UserRole, departmentId?: string, search?: string) {
    const skip = (page - 1) * limit;
    const trimmed = search?.trim();
    const where = {
      ...(role ? { user: { role } } : {}),
      ...(departmentId ? { departmentId } : {}),
      ...(trimmed
        ? {
            OR: [
              { firstName: { contains: trimmed, mode: 'insensitive' as const } },
              { lastName: { contains: trimmed, mode: 'insensitive' as const } },
              { employeeCode: { contains: trimmed, mode: 'insensitive' as const } },
              { user: { email: { contains: trimmed, mode: 'insensitive' as const } } }
            ]
          }
        : {})
    };
    const [items, total] = await Promise.all([
      this.prisma.staff.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          phone: true,
          inviteStatus: true,
          isActive: true,
          departmentId: true,
          department: { select: { id: true, code: true, name: true } },
          user: { select: { id: true, email: true, role: true, isActive: true } },
          provider: { select: { id: true, licenseNumber: true, specialty: true, timezone: true } },
          createdAt: true
        }
      }),
      this.prisma.staff.count({ where })
    ]);
    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  private classifySmtpError(err: unknown): {
    status: 'DEFINITIVE_FAILURE' | 'AMBIGUOUS_TIMEOUT';
    reasonCode: string;
    userMessage: string;
  } {
    const e = (err ?? {}) as {
      code?: string;
      command?: string;
      responseCode?: number;
      message?: string;
    };
    const code = String(e.code ?? '').toUpperCase();
    const command = String(e.command ?? '').toUpperCase();
    const responseCode = typeof e.responseCode === 'number' ? e.responseCode : 0;
    const msg = String(e.message ?? '');

    if (code === 'EAUTH' || responseCode === 535 || responseCode === 534 || responseCode === 530) {
      return {
        status: 'DEFINITIVE_FAILURE',
        reasonCode: 'SMTP_AUTH_FAILED',
        userMessage: 'SMTP authentication failed. Verify SMTP_USER and your SMTP password or Google App Password.'
      };
    }

    if (
      ['ECONNREFUSED', 'ENOTFOUND', 'EHOSTUNREACH', 'ENETUNREACH', 'EAI_AGAIN'].includes(code) ||
      ((code === 'ECONNRESET' || code === 'ESOCKET') && command === 'CONN')
    ) {
      return {
        status: 'DEFINITIVE_FAILURE',
        reasonCode: 'SMTP_UNREACHABLE',
        userMessage: 'Email server is unavailable. Check SMTP_HOST, SMTP_PORT, and network connectivity.'
      };
    }

    if (
      code === 'EPROTO' ||
      code.startsWith('ERR_TLS') ||
      msg.toLowerCase().includes('wrong version number') ||
      msg.toLowerCase().includes('self-signed') ||
      msg.toLowerCase().includes('certificate')
    ) {
      return {
        status: 'DEFINITIVE_FAILURE',
        reasonCode: 'SMTP_TLS_ERROR',
        userMessage: 'SMTP TLS connection failed. Verify SMTP_PORT and SMTP_SECURE settings.'
      };
    }

    if (responseCode >= 500 && responseCode < 600) {
      return {
        status: 'DEFINITIVE_FAILURE',
        reasonCode: `SMTP_REJECTED_${responseCode}`,
        userMessage: 'Email server rejected the invitation email. Verify the recipient address and SMTP sender settings.'
      };
    }

    if (code === 'ETIMEDOUT' || (code === 'ESOCKET' && command === 'DATA')) {
      return {
        status: 'AMBIGUOUS_TIMEOUT',
        reasonCode: 'SMTP_TIMEOUT',
        userMessage: 'Email delivery timed out before confirmation. Account remains pending; resend invitation if needed.'
      };
    }

    if (command === 'DATA') {
      return {
        status: 'AMBIGUOUS_TIMEOUT',
        reasonCode: 'SMTP_DATA_UNCERTAIN',
        userMessage: 'Email delivery status is uncertain. Account remains pending; resend invitation if needed.'
      };
    }

    return {
      status: 'DEFINITIVE_FAILURE',
      reasonCode: code ? `SMTP_${code}` : 'SMTP_DELIVERY_FAILED',
      userMessage: 'Email delivery failed. Check SMTP/Mailpit configuration.'
    };
  }

  private async sendStaffInvitationEmail(params: {
    to: string;
    fullName: string;
    role: UserRole;
    departmentName: string;
    rawToken: string;
  }): Promise<
    | { status: 'SENT' }
    | { status: 'DEFINITIVE_FAILURE' | 'AMBIGUOUS_TIMEOUT'; reasonCode: string; userMessage: string }
  > {
    const env = getEnv();
    const isSandboxHost = ['127.0.0.1', 'localhost', 'mailpit'].includes(env.SMTP_HOST.toLowerCase());
    if (!isSandboxHost && !env.EMAIL_EXTERNAL_ENABLED) {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'STAFF_INVITE_EMAIL_BLOCKED',
          reasonCode: 'SMTP_EXTERNAL_DISABLED',
          host: env.SMTP_HOST,
          port: env.SMTP_PORT
        })
      );
      return {
        status: 'DEFINITIVE_FAILURE',
        reasonCode: 'SMTP_EXTERNAL_DISABLED',
        userMessage: 'External email delivery is disabled. Set EMAIL_EXTERNAL_ENABLED=true or use Mailpit.'
      };
    }

    const setupUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/activate?token=${encodeURIComponent(params.rawToken)}`;
    const roleLabel = params.role.replace(/_/g, ' ');
    const subject = 'MediCore — Activate Your Staff Account';
    const textBody = [
      `Hello ${params.fullName},`,
      '',
      `A MediCore staff account has been created for you.`,
      `Registered Email: ${params.to}`,
      `Assigned Role: ${roleLabel}`,
      `Department: ${params.departmentName}`,
      '',
      `Set your password using this single-use link (valid for ${env.INVITATION_TOKEN_TTL_HOURS} hours):`,
      setupUrl,
      '',
      'MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.'
    ].join('\n');
    const htmlBody = [
      `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f172a;">`,
      `<h2 style="color:#0369a1;">MediCore — Activate Your Staff Account</h2>`,
      `<p>Hello ${params.fullName},</p>`,
      `<p>A MediCore staff account has been created for you with the following details:</p>`,
      `<ul><li><strong>Email:</strong> ${params.to}</li><li><strong>Role:</strong> ${roleLabel}</li><li><strong>Department:</strong> ${params.departmentName}</li></ul>`,
      `<p>Click below to set your password and activate your account (single-use link valid for ${env.INVITATION_TOKEN_TTL_HOURS} hours):</p>`,
      `<p><a href="${setupUrl}" style="display:inline-block;padding:10px 18px;background:#0284c7;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;">Activate Staff Account</a></p>`,
      `<p style="font-size:12px;color:#475569;">If the button does not work, copy this link: ${setupUrl}</p>`,
      `<hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;"/>`,
      `<p style="font-size:11px;color:#64748b;">MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.</p>`,
      `</div>`
    ].join('');

    if (env.EMAIL_PROVIDER === 'gmail_api') {
      if (!env.EMAIL_EXTERNAL_ENABLED) {
        return {
          status: 'DEFINITIVE_FAILURE',
          reasonCode: 'EMAIL_EXTERNAL_DISABLED',
          userMessage: 'External email delivery is disabled. Set EMAIL_EXTERNAL_ENABLED=true.'
        };
      }
      if (!env.GMAIL_USER || !env.GMAIL_CLIENT_ID || !env.GMAIL_CLIENT_SECRET || !env.GMAIL_REFRESH_TOKEN) {
        return {
          status: 'DEFINITIVE_FAILURE',
          reasonCode: 'GMAIL_CREDENTIALS_MISSING',
          userMessage:
            'Gmail API credentials are missing. Configure GMAIL_USER, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN.'
        };
      }

      let rawMime: string;
      try {
        const mimeComposer = nodemailer.createTransport({
          streamTransport: true,
          newline: 'unix',
          buffer: true
        });
        const composed = await mimeComposer.sendMail({
          from: `"${env.SMTP_FROM_NAME}" <${env.GMAIL_USER}>`,
          to: params.to,
          subject,
          text: textBody,
          html: htmlBody
        });
        const buf = Buffer.isBuffer(composed.message)
          ? composed.message
          : Buffer.from(String(composed.message));
        rawMime = buf.toString('base64url');
      } catch {
        return {
          status: 'DEFINITIVE_FAILURE',
          reasonCode: 'GMAIL_MIME_ERROR',
          userMessage: 'Failed to compose staff invitation email message.'
        };
      }

      let accessToken = '';
      try {
        const tokenBody = new URLSearchParams({
          client_id: env.GMAIL_CLIENT_ID,
          client_secret: env.GMAIL_CLIENT_SECRET,
          refresh_token: env.GMAIL_REFRESH_TOKEN,
          grant_type: 'refresh_token'
        });
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: tokenBody.toString(),
          signal: AbortSignal.timeout(10000)
        });
        const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
          access_token?: string;
          error?: string;
        };
        if (!tokenRes.ok || !tokenJson.access_token) {
          const oauthErr = String(tokenJson.error ?? '');
          console.error(
            JSON.stringify({
              level: 'error',
              event: 'GMAIL_OAUTH_REFRESH_FAILED',
              status: tokenRes.status,
              oauthError: oauthErr || 'unknown'
            })
          );
          if (oauthErr === 'invalid_grant' || tokenRes.status === 400 || tokenRes.status === 401) {
            return {
              status: 'DEFINITIVE_FAILURE',
              reasonCode: 'GMAIL_OAUTH_EXPIRED',
              userMessage:
                'Gmail OAuth authorization failed or refresh token expired (7-day limit in Testing mode). Re-authorize Gmail OAuth and update GMAIL_REFRESH_TOKEN.'
            };
          }
          return {
            status: 'DEFINITIVE_FAILURE',
            reasonCode: `GMAIL_OAUTH_HTTP_${tokenRes.status}`,
            userMessage: 'Gmail OAuth token service is unavailable. Please retry shortly.'
          };
        }
        accessToken = tokenJson.access_token;
      } catch (err) {
        const isTimeout = err instanceof Error && err.name === 'TimeoutError';
        return {
          status: 'DEFINITIVE_FAILURE',
          reasonCode: isTimeout ? 'GMAIL_OAUTH_TIMEOUT' : 'GMAIL_OAUTH_NETWORK_ERROR',
          userMessage: 'Unable to reach Google OAuth service for Gmail delivery.'
        };
      }

      try {
        const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ raw: rawMime }),
          signal: AbortSignal.timeout(10000)
        });
        if (!sendRes.ok) {
          console.error(
            JSON.stringify({
              level: 'error',
              event: 'GMAIL_API_SEND_FAILED',
              status: sendRes.status
            })
          );
          if (sendRes.status === 401 || sendRes.status === 403) {
            return {
              status: 'DEFINITIVE_FAILURE',
              reasonCode: 'GMAIL_API_AUTH_FAILED',
              userMessage: 'Gmail API authorization failed. Verify gmail.send scope and OAuth credentials.'
            };
          }
          if (sendRes.status === 429 || sendRes.status >= 500) {
            return {
              status: 'AMBIGUOUS_TIMEOUT',
              reasonCode: `GMAIL_API_HTTP_${sendRes.status}`,
              userMessage:
                'Gmail API delivery status is uncertain. Account remains pending; resend invitation if needed.'
            };
          }
          return {
            status: 'DEFINITIVE_FAILURE',
            reasonCode: `GMAIL_API_REJECTED_${sendRes.status}`,
            userMessage: 'Gmail API rejected the invitation email. Verify recipient address and Gmail configuration.'
          };
        }
        return { status: 'SENT' };
      } catch (err) {
        const isTimeout = err instanceof Error && err.name === 'TimeoutError';
        return {
          status: isTimeout ? 'AMBIGUOUS_TIMEOUT' : 'DEFINITIVE_FAILURE',
          reasonCode: isTimeout ? 'GMAIL_API_TIMEOUT' : 'GMAIL_API_NETWORK_ERROR',
          userMessage: isTimeout
            ? 'Gmail API delivery timed out. Account remains pending; resend invitation if needed.'
            : 'Gmail API service is unavailable.'
        };
      }
    }

    if (env.EMAIL_PROVIDER === 'resend') {
      if (!env.EMAIL_EXTERNAL_ENABLED) {
        return {
          status: 'DEFINITIVE_FAILURE',
          reasonCode: 'EMAIL_EXTERNAL_DISABLED',
          userMessage: 'External email delivery is disabled. Set EMAIL_EXTERNAL_ENABLED=true.'
        };
      }
      if (!env.RESEND_API_KEY) {
        return {
          status: 'DEFINITIVE_FAILURE',
          reasonCode: 'RESEND_API_KEY_MISSING',
          userMessage: 'RESEND_API_KEY is missing for HTTPS email delivery.'
        };
      }
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.RESEND_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            from: `${env.SMTP_FROM_NAME} <${env.SMTP_FROM}>`,
            to: [params.to],
            subject,
            text: textBody,
            html: htmlBody
          }),
          signal: AbortSignal.timeout(10000)
        });
        if (!res.ok) {
          return {
            status: res.status >= 500 ? 'AMBIGUOUS_TIMEOUT' : 'DEFINITIVE_FAILURE',
            reasonCode: `RESEND_HTTP_${res.status}`,
            userMessage: 'HTTPS email delivery failed. Check RESEND_API_KEY and verified sender domain.'
          };
        }
        return { status: 'SENT' };
      } catch (err) {
        const isTimeout = err instanceof Error && err.name === 'TimeoutError';
        return {
          status: isTimeout ? 'AMBIGUOUS_TIMEOUT' : 'DEFINITIVE_FAILURE',
          reasonCode: isTimeout ? 'RESEND_TIMEOUT' : 'RESEND_NETWORK_ERROR',
          userMessage: isTimeout
            ? 'HTTPS email delivery timed out. Account remains pending; resend invitation if needed.'
            : 'HTTPS email service unavailable.'
        };
      }
    }

    if (!isSandboxHost && (!env.SMTP_USER || !env.SMTP_PASS)) {
      return {
        status: 'DEFINITIVE_FAILURE',
        reasonCode: 'SMTP_CREDENTIALS_MISSING',
        userMessage: 'SMTP authentication credentials are missing. Configure SMTP_USER and SMTP_PASS.'
      };
    }

    const normalizedPass =
      env.SMTP_HOST.toLowerCase() === 'smtp.gmail.com' &&
      /^[a-z0-9]{4}(?:\s+[a-z0-9]{4}){3}$/i.test(env.SMTP_PASS.trim())
        ? env.SMTP_PASS.replace(/\s+/g, '')
        : env.SMTP_PASS;

    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      tls: { rejectUnauthorized: true },
      ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: normalizedPass } } : {})
    });

    try {
      await transporter.verify();
      await transporter.sendMail({
        from: `"${env.SMTP_FROM_NAME}" <${env.SMTP_FROM}>`,
        to: params.to,
        subject,
        text: textBody,
        html: htmlBody
      });
      return { status: 'SENT' };
    } catch (err) {
      const classified = this.classifySmtpError(err);
      const e = (err ?? {}) as { code?: string; command?: string; responseCode?: number };
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'STAFF_INVITE_EMAIL_FAILED',
          reasonCode: classified.reasonCode,
          smtpCode: e.code ?? null,
          smtpCommand: e.command ?? null,
          smtpResponseCode: e.responseCode ?? null,
          host: env.SMTP_HOST,
          port: env.SMTP_PORT,
          secure: env.SMTP_SECURE
        })
      );
      return classified;
    }
  }

  async getStaffById(id: string) {
    const staff = await this.prisma.staff.findUnique({
      where: { id },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        phone: true,
        isActive: true,
        departmentId: true,
        department: { select: { id: true, code: true, name: true } },
        user: { select: { id: true, email: true, role: true, isActive: true } },
        provider: { select: { id: true, licenseNumber: true, specialty: true, consultationMinutes: true, timezone: true } }
      }
    });
    if (!staff) throw new NotFoundError('Staff member not found');
    return staff;
  }

  async createStaff(
    actor: AuthenticatedUser,
    input: {
      email: string;
      password?: string;
      role: UserRole;
      departmentId: string;
      employeeCode: string;
      firstName: string;
      lastName: string;
      phone?: string;
      licenseNumber?: string;
      specialty?: string;
      consultationMinutes?: number;
      timezone?: string;
    },
    requestId: string
  ) {
    if (input.role === UserRole.PATIENT) {
      throw new BadRequestError('Staff accounts cannot have PATIENT role');
    }
    if (input.role === UserRole.DOCTOR && (!input.licenseNumber || !input.specialty)) {
      throw new BadRequestError('Doctors require licenseNumber and specialty');
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const normalizedCode = input.employeeCode.trim().toUpperCase();

    const [existingEmail, existingCode] = await Promise.all([
      this.prisma.user.findUnique({ where: { email: normalizedEmail } }),
      this.prisma.staff.findUnique({ where: { employeeCode: normalizedCode } })
    ]);
    if (existingEmail) throw new ConflictError('Email already exists');
    if (existingCode) throw new ConflictError('Employee code already exists');

    if (input.role === UserRole.DOCTOR && input.licenseNumber) {
      const existingLicense = await this.prisma.provider.findUnique({
        where: { licenseNumber: input.licenseNumber.trim() }
      });
      if (existingLicense) throw new ConflictError('Provider license number already exists');
    }

    const dept = await this.prisma.department.findUnique({ where: { id: input.departmentId } });
    if (!dept) throw new BadRequestError('Department not found');

    const env = getEnv();
    const tz = assertValidTimeZone(input.timezone ?? dept.timezone ?? DEFAULT_HOSPITAL_TIMEZONE);
    const usesInviteFlow = !input.password;
    const secretInput = input.password ?? crypto.randomBytes(32).toString('hex');
    const passwordHash = await argon2.hash(secretInput, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1
    });

    const rawInviteToken = usesInviteFlow ? crypto.randomBytes(32).toString('hex') : null;
    const inviteTokenHash = rawInviteToken
      ? crypto.createHash('sha256').update(rawInviteToken).digest('hex')
      : null;

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          role: input.role,
          isActive: !usesInviteFlow
        },
        select: { id: true, email: true, role: true, isActive: true }
      });

      const staff = await tx.staff.create({
        data: {
          userId: user.id,
          departmentId: input.departmentId,
          employeeCode: normalizedCode,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          phone: input.phone?.trim(),
          inviteStatus: usesInviteFlow ? 'PENDING_ACTIVATION' : 'ACTIVE',
          isActive: !usesInviteFlow
        }
      });

      if (inviteTokenHash) {
        await tx.staffActivationToken.create({
          data: {
            userId: user.id,
            tokenHash: inviteTokenHash,
            expiresAt: new Date(Date.now() + env.INVITATION_TOKEN_TTL_HOURS * 3600 * 1000)
          }
        });
      }

      let provider = null;
      if (input.role === UserRole.DOCTOR) {
        provider = await tx.provider.create({
          data: {
            staffId: staff.id,
            departmentId: input.departmentId,
            licenseNumber: input.licenseNumber!.trim(),
            specialty: input.specialty!.trim(),
            consultationMinutes: input.consultationMinutes ?? 30,
            timezone: tz
          }
        });
      }

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'STAFF_CREATE',
          resourceType: 'STAFF',
          resourceId: staff.id,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: `ROLE_${input.role}`
        },
        { tx }
      );

      return { user, staff, provider };
    });

    let emailDelivered = true;
    let deliveryUncertain = false;
    let warning: string | undefined;
    if (rawInviteToken) {
      const delivery = await this.sendStaffInvitationEmail({
        to: normalizedEmail,
        fullName: `${created.staff.firstName} ${created.staff.lastName}`,
        role: input.role,
        departmentName: dept.name,
        rawToken: rawInviteToken
      });

      if (delivery.status === 'DEFINITIVE_FAILURE') {
        await this.prisma.$transaction(async (tx) => {
          await tx.staffActivationToken.deleteMany({ where: { userId: created.user.id } });
          if (created.provider) {
            await tx.provider.deleteMany({ where: { id: created.provider.id } });
          }
          await tx.staff.deleteMany({ where: { id: created.staff.id } });
          await tx.user.deleteMany({ where: { id: created.user.id } });
          await auditService.record(
            {
              actorUserId: actor.userId,
              actorRole: actor.role,
              action: 'STAFF_CREATE_ROLLED_BACK',
              resourceType: 'STAFF',
              resourceId: created.staff.id,
              outcome: AuditOutcome.ERROR,
              requestId,
              reasonCode: delivery.reasonCode
            },
            { tx }
          );
        });
        throw new ServiceUnavailableError(`${delivery.userMessage} Staff creation was rolled back.`);
      }

      if (delivery.status === 'AMBIGUOUS_TIMEOUT') {
        emailDelivered = false;
        deliveryUncertain = true;
        warning = delivery.userMessage;
        await this.prisma.$transaction(async (tx) => {
          await tx.staff.update({
            where: { id: created.staff.id },
            data: { inviteStatus: 'DELIVERY_UNCERTAIN' }
          });
          await auditService.record(
            {
              actorUserId: actor.userId,
              actorRole: actor.role,
              action: 'STAFF_INVITE_DELIVERY_UNCERTAIN',
              resourceType: 'STAFF',
              resourceId: created.staff.id,
              outcome: AuditOutcome.ERROR,
              requestId,
              reasonCode: delivery.reasonCode
            },
            { tx }
          );
        });
        created.staff = { ...created.staff, inviteStatus: 'DELIVERY_UNCERTAIN' };
      }
    }

    return { ...created, emailDelivered, deliveryUncertain, ...(warning ? { warning } : {}) };
  }

  async resendStaffInvite(actor: AuthenticatedUser, staffId: string, requestId: string) {
    const staff = await this.prisma.staff.findUnique({
      where: { id: staffId },
      include: {
        user: { select: { id: true, email: true, role: true, isActive: true } },
        department: { select: { name: true } }
      }
    });
    if (!staff) throw new NotFoundError('Staff member not found');

    const pendingStatuses = ['PENDING_ACTIVATION', 'PENDING_INVITATION', 'DELIVERY_UNCERTAIN', 'EMAIL_FAILED'];
    const isPending = pendingStatuses.includes(staff.inviteStatus);
    if (staff.inviteStatus === 'INACTIVE' || (!isPending && (!staff.isActive || !staff.user.isActive))) {
      throw new ConflictError('Cannot invite an inactive staff account');
    }

    const env = getEnv();
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    await this.prisma.$transaction(async (tx) => {
      await tx.staffActivationToken.updateMany({
        where: { userId: staff.userId, usedAt: null },
        data: { usedAt: new Date() }
      });

      await tx.staffActivationToken.create({
        data: {
          userId: staff.userId,
          tokenHash,
          expiresAt: new Date(Date.now() + env.INVITATION_TOKEN_TTL_HOURS * 3600 * 1000)
        }
      });

      await tx.staff.update({
        where: { id: staff.id },
        data: { inviteStatus: 'PENDING_ACTIVATION' }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'STAFF_INVITE_RESENT',
          resourceType: 'STAFF',
          resourceId: staff.id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
    });

    const delivery = await this.sendStaffInvitationEmail({
      to: staff.user.email,
      fullName: `${staff.firstName} ${staff.lastName}`,
      role: staff.user.role,
      departmentName: staff.department?.name ?? 'General',
      rawToken
    });

    if (delivery.status === 'DEFINITIVE_FAILURE') {
      await this.prisma.staff.update({
        where: { id: staff.id },
        data: { inviteStatus: 'EMAIL_FAILED' }
      });
      throw new ServiceUnavailableError(delivery.userMessage);
    }

    if (delivery.status === 'AMBIGUOUS_TIMEOUT') {
      await this.prisma.staff.update({
        where: { id: staff.id },
        data: { inviteStatus: 'DELIVERY_UNCERTAIN' }
      });
      return { staffId: staff.id, emailDelivered: false, deliveryUncertain: true, warning: delivery.userMessage };
    }

    return { staffId: staff.id, emailDelivered: true, deliveryUncertain: false };
  }

  async getCareAssignmentOptions() {
    const [patients, staff] = await Promise.all([
      this.prisma.patient.findMany({
        where: { isActive: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        take: 200,
        select: { id: true, mrn: true, firstName: true, lastName: true }
      }),
      this.prisma.staff.findMany({
        where: { isActive: true, user: { role: { in: [UserRole.DOCTOR, UserRole.NURSE] }, isActive: true } },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        take: 200,
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          department: { select: { name: true } },
          user: { select: { role: true } }
        }
      })
    ]);
    return { patients, staff };
  }

  async getMyStaffProfile(actor: AuthenticatedUser) {
    if (!actor.staffId) {
      throw new ForbiddenError('Staff profile not found for this account');
    }
    return this.getStaffById(actor.staffId);
  }

  async updateMyStaffProfile(
    actor: AuthenticatedUser,
    input: { firstName?: string; lastName?: string; phone?: string },
    requestId: string
  ) {
    if (!actor.staffId) {
      throw new ForbiddenError('Staff profile not found for this account');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.staff.update({
        where: { id: actor.staffId! },
        data: {
          firstName: input.firstName?.trim(),
          lastName: input.lastName?.trim(),
          phone: input.phone?.trim()
        },
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          phone: true,
          isActive: true,
          department: { select: { id: true, code: true, name: true } },
          user: { select: { id: true, email: true, role: true, isActive: true } },
          provider: { select: { id: true, licenseNumber: true, specialty: true, consultationMinutes: true, timezone: true } }
        }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'STAFF_SELF_PROFILE_UPDATE',
          resourceType: 'STAFF',
          resourceId: actor.staffId!,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );

      return updated;
    });
  }

  async updateStaff(
    actor: AuthenticatedUser,
    staffId: string,
    input: { role?: UserRole; isActive?: boolean; departmentId?: string; firstName?: string; lastName?: string; phone?: string },
    requestId: string
  ) {
    const existing = await this.prisma.staff.findUnique({
      where: { id: staffId },
      include: { user: true }
    });
    if (!existing) throw new NotFoundError('Staff member not found');

    if (input.role === UserRole.PATIENT) {
      throw new BadRequestError('Cannot assign PATIENT role to staff');
    }

    // Prevent deactivating or demoting the last active HOSPITAL_ADMIN
    const demotingAdmin =
      existing.user.role === UserRole.HOSPITAL_ADMIN &&
      ((input.isActive === false) || (input.role && input.role !== UserRole.HOSPITAL_ADMIN));

    if (demotingAdmin) {
      const activeAdmins = await this.prisma.user.count({
        where: { role: UserRole.HOSPITAL_ADMIN, isActive: true }
      });
      if (activeAdmins <= 1) {
        throw new ConflictError('Cannot deactivate or demote the last active hospital administrator');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const nextInviteStatus =
        input.isActive === false
          ? 'INACTIVE'
          : input.isActive === true && existing.inviteStatus === 'INACTIVE'
          ? 'ACTIVE'
          : undefined;

      const updatedStaff = await tx.staff.update({
        where: { id: staffId },
        data: {
          departmentId: input.departmentId,
          firstName: input.firstName?.trim(),
          lastName: input.lastName?.trim(),
          phone: input.phone?.trim(),
          isActive: input.isActive,
          ...(nextInviteStatus ? { inviteStatus: nextInviteStatus } : {})
        }
      });

      if (input.isActive === false) {
        await tx.staffActivationToken.updateMany({
          where: { userId: existing.userId, usedAt: null },
          data: { usedAt: new Date() }
        });
      }

      const securityChanged =
        (input.isActive !== undefined && input.isActive !== existing.user.isActive) ||
        (input.role !== undefined && input.role !== existing.user.role);

      const updatedUser = await tx.user.update({
        where: { id: existing.userId },
        data: {
          role: input.role,
          isActive: input.isActive
        },
        select: { id: true, email: true, role: true, isActive: true }
      });

      if (securityChanged) {
        await tx.refreshSession.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'ADMIN_ACCOUNT_CHANGE' }
        });
      }

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'STAFF_UPDATE',
          resourceType: 'STAFF',
          resourceId: staffId,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: securityChanged ? 'SECURITY_STATE_CHANGED' : 'PROFILE_UPDATED'
        },
        { tx }
      );

      return { staff: updatedStaff, user: updatedUser };
    });
  }

  // --------------------------------------------------------------------------
  // PROVIDERS & AVAILABILITY & SLOTS
  // --------------------------------------------------------------------------
  async listProviders(page: number, limit: number, departmentId?: string) {
    const skip = (page - 1) * limit;
    const where = {
      ...(departmentId ? { departmentId } : {}),
      staff: { isActive: true }
    };
    const [items, total] = await Promise.all([
      this.prisma.provider.findMany({
        where,
        orderBy: { specialty: 'asc' },
        skip,
        take: limit,
        select: {
          id: true,
          specialty: true,
          consultationMinutes: true,
          timezone: true,
          isAcceptingPatients: true,
          department: { select: { id: true, code: true, name: true } },
          staff: { select: { id: true, firstName: true, lastName: true } },
          availabilities: {
            where: { isActive: true },
            orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
            select: { dayOfWeek: true, startTime: true, endTime: true, timezone: true }
          }
        }
      }),
      this.prisma.provider.count({ where })
    ]);
    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async getProviderById(id: string) {
    const provider = await this.prisma.provider.findUnique({
      where: { id },
      select: {
        id: true,
        specialty: true,
        consultationMinutes: true,
        timezone: true,
        isAcceptingPatients: true,
        department: { select: { id: true, code: true, name: true } },
        staff: { select: { id: true, firstName: true, lastName: true } },
        availabilities: {
          where: { isActive: true },
          orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
          select: {
            id: true,
            dayOfWeek: true,
            startTime: true,
            endTime: true,
            timezone: true,
            isActive: true
          }
        }
      }
    });
    if (!provider) throw new NotFoundError('Provider not found');
    return provider;
  }

  async listAvailability(providerId: string) {
    const provider = await this.prisma.provider.findUnique({ where: { id: providerId } });
    if (!provider) throw new NotFoundError('Provider not found');
    return this.prisma.providerAvailability.findMany({
      where: { providerId },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }]
    });
  }

  async createAvailability(
    actor: AuthenticatedUser,
    providerId: string,
    input: { dayOfWeek: number; startTime: string; endTime: string; timezone?: string },
    requestId: string
  ) {
    const provider = await this.prisma.provider.findUnique({ where: { id: providerId } });
    if (!provider) throw new NotFoundError('Provider not found');

    if (actor.role !== UserRole.HOSPITAL_ADMIN && actor.staffId !== provider.staffId) {
      throw new ForbiddenError('Not authorized to modify this provider schedule');
    }

    const start = parseTimeString(input.startTime);
    const end = parseTimeString(input.endTime);
    if (start.hour * 60 + start.minute >= end.hour * 60 + end.minute) {
      throw new BadRequestError('Availability endTime must be after startTime');
    }

    const tz = assertValidTimeZone(input.timezone ?? provider.timezone ?? DEFAULT_HOSPITAL_TIMEZONE);
    const newStartMin = start.hour * 60 + start.minute;
    const newEndMin = end.hour * 60 + end.minute;

    const sameDayAvails = await this.prisma.providerAvailability.findMany({
      where: { providerId, dayOfWeek: input.dayOfWeek, isActive: true }
    });
    const hasOverlap = sameDayAvails.some((av) => {
      const es = parseTimeString(av.startTime);
      const ee = parseTimeString(av.endTime);
      return newStartMin < ee.hour * 60 + ee.minute && newEndMin > es.hour * 60 + es.minute;
    });
    if (hasOverlap) {
      throw new ConflictError('Availability overlaps with an existing active period on this day');
    }

    return this.prisma.$transaction(async (tx) => {
      const avail = await tx.providerAvailability.create({
        data: {
          providerId,
          dayOfWeek: input.dayOfWeek,
          startTime: input.startTime,
          endTime: input.endTime,
          timezone: tz,
          isActive: true
        }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PROVIDER_AVAILABILITY_CREATE',
          resourceType: 'PROVIDER_AVAILABILITY',
          resourceId: avail.id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return avail;
    });
  }

  async updateAvailability(
    actor: AuthenticatedUser,
    providerId: string,
    availabilityId: string,
    input: { startTime?: string; endTime?: string; isActive?: boolean; timezone?: string },
    requestId: string
  ) {
    const provider = await this.prisma.provider.findUnique({ where: { id: providerId } });
    if (!provider) throw new NotFoundError('Provider not found');

    if (actor.role !== UserRole.HOSPITAL_ADMIN && actor.staffId !== provider.staffId) {
      throw new ForbiddenError('Not authorized to modify this provider schedule');
    }

    const existing = await this.prisma.providerAvailability.findFirst({
      where: { id: availabilityId, providerId }
    });
    if (!existing) throw new NotFoundError('Availability record not found');

    const startTime = input.startTime ?? existing.startTime;
    const endTime = input.endTime ?? existing.endTime;
    const s = parseTimeString(startTime);
    const e = parseTimeString(endTime);
    if (s.hour * 60 + s.minute >= e.hour * 60 + e.minute) {
      throw new BadRequestError('endTime must be after startTime');
    }
    const tz = input.timezone ? assertValidTimeZone(input.timezone) : undefined;
    const nextIsActive = input.isActive ?? existing.isActive;

    if (nextIsActive) {
      const sMin = s.hour * 60 + s.minute;
      const eMin = e.hour * 60 + e.minute;
      const others = await this.prisma.providerAvailability.findMany({
        where: { providerId, dayOfWeek: existing.dayOfWeek, isActive: true, id: { not: availabilityId } }
      });
      const overlaps = others.some((av) => {
        const es = parseTimeString(av.startTime);
        const ee = parseTimeString(av.endTime);
        return sMin < ee.hour * 60 + ee.minute && eMin > es.hour * 60 + es.minute;
      });
      if (overlaps) {
        throw new ConflictError('Updated period overlaps with another active period on this day');
      }
    }

    const futureAppts = await this.prisma.appointment.findMany({
      where: {
        providerId,
        startAt: { gte: new Date() },
        status: { in: [AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED, AppointmentStatus.CHECKED_IN, AppointmentStatus.IN_PROGRESS] }
      },
      select: { startAt: true }
    });
    const availZone = tz ?? existing.timezone ?? DEFAULT_HOSPITAL_TIMEZONE;
    const conflictingAppointmentsCount = futureAppts.filter((a) => {
      const local = DateTime.fromJSDate(a.startAt, { zone: 'utc' }).setZone(availZone);
      if (local.weekday % 7 !== existing.dayOfWeek) return false;
      const apptMin = local.hour * 60 + local.minute;
      const oldS = parseTimeString(existing.startTime);
      const oldE = parseTimeString(existing.endTime);
      const wasInOld = apptMin >= oldS.hour * 60 + oldS.minute && apptMin < oldE.hour * 60 + oldE.minute;
      if (!wasInOld) return false;
      if (!nextIsActive) return true;
      return apptMin < s.hour * 60 + s.minute || apptMin >= e.hour * 60 + e.minute;
    }).length;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.providerAvailability.update({
        where: { id: availabilityId },
        data: { startTime, endTime, isActive: input.isActive, timezone: tz }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PROVIDER_AVAILABILITY_UPDATE',
          resourceType: 'PROVIDER_AVAILABILITY',
          resourceId: availabilityId,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return Object.assign(updated, {
        conflictingAppointmentsCount,
        ...(conflictingAppointmentsCount > 0
          ? {
              warning: `${conflictingAppointmentsCount} existing appointment(s) fall within the changed period and were preserved.`
            }
          : {})
      });
    });
  }

  async listLeaves(providerId: string) {
    const provider = await this.prisma.provider.findUnique({ where: { id: providerId } });
    if (!provider) throw new NotFoundError('Provider not found');
    return this.prisma.providerLeave.findMany({
      where: { providerId },
      orderBy: { leaveDate: 'asc' }
    });
  }

  async createLeave(
    actor: AuthenticatedUser,
    providerId: string,
    input: { leaveDate: string; reason?: string },
    requestId: string
  ) {
    const provider = await this.prisma.provider.findUnique({ where: { id: providerId } });
    if (!provider) throw new NotFoundError('Provider not found');
    if (actor.role !== UserRole.HOSPITAL_ADMIN && actor.staffId !== provider.staffId) {
      throw new ForbiddenError('Not authorized to modify this provider schedule');
    }
    const tz = provider.timezone || DEFAULT_HOSPITAL_TIMEZONE;
    const day = DateTime.fromISO(input.leaveDate, { zone: tz });
    if (!day.isValid) throw new BadRequestError('Invalid leaveDate');

    const dayStartUtc = day.startOf('day').toUTC().toJSDate();
    const dayEndUtc = day.endOf('day').toUTC().toJSDate();
    const conflictingAppointmentsCount = await this.prisma.appointment.count({
      where: {
        providerId,
        startAt: { lt: dayEndUtc },
        endAt: { gt: dayStartUtc },
        status: { in: [AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED, AppointmentStatus.CHECKED_IN, AppointmentStatus.IN_PROGRESS] }
      }
    });

    const existing = await this.prisma.providerLeave.findUnique({
      where: { providerId_leaveDate: { providerId, leaveDate: input.leaveDate } }
    });
    if (existing) throw new ConflictError('This date is already marked as unavailable');

    const leave = await this.prisma.providerLeave.create({
      data: { providerId, leaveDate: input.leaveDate, reason: input.reason?.trim() }
    });
    await auditService.record({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PROVIDER_LEAVE_CREATE',
      resourceType: 'PROVIDER_LEAVE',
      resourceId: leave.id,
      outcome: AuditOutcome.ALLOW,
      requestId
    });
    return {
      leave,
      conflictingAppointmentsCount,
      ...(conflictingAppointmentsCount > 0
        ? { warning: `${conflictingAppointmentsCount} existing appointment(s) on this date were preserved.` }
        : {})
    };
  }

  async deleteLeave(actor: AuthenticatedUser, providerId: string, leaveId: string, requestId: string) {
    const provider = await this.prisma.provider.findUnique({ where: { id: providerId } });
    if (!provider) throw new NotFoundError('Provider not found');
    if (actor.role !== UserRole.HOSPITAL_ADMIN && actor.staffId !== provider.staffId) {
      throw new ForbiddenError('Not authorized to modify this provider schedule');
    }
    const existing = await this.prisma.providerLeave.findUnique({ where: { id: leaveId } });
    if (!existing || existing.providerId !== providerId) throw new NotFoundError('Leave entry not found');
    await this.prisma.providerLeave.delete({ where: { id: leaveId } });
    await auditService.record({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PROVIDER_LEAVE_DELETE',
      resourceType: 'PROVIDER_LEAVE',
      resourceId: leaveId,
      outcome: AuditOutcome.ALLOW,
      requestId
    });
  }

  async deleteAvailability(
    actor: AuthenticatedUser,
    providerId: string,
    availabilityId: string,
    requestId: string
  ) {
    const provider = await this.prisma.provider.findUnique({ where: { id: providerId } });
    if (!provider) throw new NotFoundError('Provider not found');

    if (actor.role !== UserRole.HOSPITAL_ADMIN && actor.staffId !== provider.staffId) {
      throw new ForbiddenError('Not authorized to delete this provider schedule');
    }

    const existing = await this.prisma.providerAvailability.findFirst({
      where: { id: availabilityId, providerId }
    });
    if (!existing) throw new NotFoundError('Availability record not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.providerAvailability.delete({ where: { id: availabilityId } });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PROVIDER_AVAILABILITY_DELETE',
          resourceType: 'PROVIDER_AVAILABILITY',
          resourceId: availabilityId,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
    });
  }

  async getAvailableSlots(providerId: string, dateIso: string, requestedTz?: string) {
    const provider = await this.prisma.provider.findUnique({
      where: { id: providerId },
      include: { availabilities: { where: { isActive: true } }, staff: true }
    });
    if (!provider || !provider.staff.isActive) {
      throw new NotFoundError('Provider not found or inactive');
    }

    const displayZone = assertValidTimeZone(requestedTz ?? provider.timezone ?? DEFAULT_HOSPITAL_TIMEZONE);
    const targetDay = DateTime.fromISO(dateIso, { zone: displayZone });
    if (!targetDay.isValid) {
      throw new BadRequestError('Invalid date format (expected YYYY-MM-DD)');
    }

    const isOnLeave = await this.prisma.providerLeave.findUnique({
      where: { providerId_leaveDate: { providerId, leaveDate: dateIso } }
    });
    if (isOnLeave) {
      return {
        providerId,
        date: dateIso,
        timezone: displayZone,
        consultationMinutes: provider.consultationMinutes,
        isOnLeave: true,
        leaveReason: isOnLeave.reason ?? null,
        slots: []
      };
    }

    const dayStartUtc = targetDay.startOf('day').toUTC().toJSDate();
    const dayEndUtc = targetDay.endOf('day').toUTC().toJSDate();

    const activeAppointments = await this.prisma.appointment.findMany({
      where: {
        providerId,
        status: {
          in: [
            AppointmentStatus.SCHEDULED,
            AppointmentStatus.CONFIRMED,
            AppointmentStatus.CHECKED_IN,
            AppointmentStatus.IN_PROGRESS
          ]
        },
        startAt: { lt: dayEndUtc },
        endAt: { gt: dayStartUtc }
      },
      select: { startAt: true, endAt: true }
    });

    const slots: Array<{ startAt: string; endAt: string; localStart: string; localEnd: string; timezone: string }> = [];
    const stepMinutes = provider.consultationMinutes || 30;
    const nowUtc = DateTime.utc();

    for (const avail of provider.availabilities) {
      const availZone = avail.timezone || DEFAULT_HOSPITAL_TIMEZONE;
      const localDateInAvailZone = DateTime.fromISO(dateIso, { zone: availZone });
      const dayOfWeek = localDateInAvailZone.weekday % 7;
      if (dayOfWeek !== avail.dayOfWeek) continue;

      const s = parseTimeString(avail.startTime);
      const e = parseTimeString(avail.endTime);

      let cursor = localDateInAvailZone.set({ hour: s.hour, minute: s.minute, second: 0, millisecond: 0 });
      const windowEnd = localDateInAvailZone.set({ hour: e.hour, minute: e.minute, second: 0, millisecond: 0 });

      while (cursor.plus({ minutes: stepMinutes }) <= windowEnd) {
        const slotEnd = cursor.plus({ minutes: stepMinutes });
        const slotStartUtc = cursor.toUTC();
        const slotEndUtc = slotEnd.toUTC();

        if (slotStartUtc > nowUtc) {
          const overlaps = activeAppointments.some(
            (a) => a.startAt < slotEndUtc.toJSDate() && a.endAt > slotStartUtc.toJSDate()
          );
          if (!overlaps) {
            slots.push({
              startAt: slotStartUtc.toISO()!,
              endAt: slotEndUtc.toISO()!,
              localStart: slotStartUtc.setZone(displayZone).toISO()!,
              localEnd: slotEndUtc.setZone(displayZone).toISO()!,
              timezone: displayZone
            });
          }
        }
        cursor = slotEnd;
      }
    }

    return {
      providerId,
      date: dateIso,
      timezone: displayZone,
      consultationMinutes: provider.consultationMinutes,
      isOnLeave: false,
      slots
    };
  }

  // --------------------------------------------------------------------------
  // CARE ASSIGNMENTS
  // --------------------------------------------------------------------------
  async listCareAssignments(actor: AuthenticatedUser, page: number, limit: number) {
    const skip = (page - 1) * limit;
    const where =
      actor.role === UserRole.DOCTOR || actor.role === UserRole.NURSE
        ? { staffId: actor.staffId }
        : actor.role === UserRole.PATIENT
          ? { patientId: actor.patientId }
          : {};

    const [items, total] = await Promise.all([
      this.prisma.careAssignment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
          staff: { select: { id: true, employeeCode: true, firstName: true, lastName: true, user: { select: { role: true } } } }
        }
      }),
      this.prisma.careAssignment.count({ where })
    ]);
    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async createCareAssignment(
    actor: AuthenticatedUser,
    input: { patientId: string; staffId: string; role: CareAssignmentRole },
    requestId: string
  ) {
    const [patient, staff] = await Promise.all([
      this.prisma.patient.findUnique({ where: { id: input.patientId } }),
      this.prisma.staff.findUnique({ where: { id: input.staffId }, include: { user: true } })
    ]);
    if (!patient) throw new NotFoundError('Patient not found');
    if (!staff || !staff.isActive) throw new NotFoundError('Active staff member not found');

    if (
      (input.role === CareAssignmentRole.ASSIGNED_NURSE && staff.user.role !== UserRole.NURSE) ||
      ((input.role === CareAssignmentRole.PRIMARY_DOCTOR || input.role === CareAssignmentRole.CONSULTING_DOCTOR) &&
        staff.user.role !== UserRole.DOCTOR)
    ) {
      throw new BadRequestError('CareAssignment role does not match staff user role');
    }

    return this.prisma.$transaction(async (tx) => {
      const assignment = await tx.careAssignment.upsert({
        where: {
          patientId_staffId_role: {
            patientId: input.patientId,
            staffId: input.staffId,
            role: input.role
          }
        },
        update: { isActive: true, endedAt: null },
        create: {
          patientId: input.patientId,
          staffId: input.staffId,
          role: input.role,
          isActive: true
        }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'CARE_ASSIGNMENT_UPSERT',
          resourceType: 'CARE_ASSIGNMENT',
          resourceId: assignment.id,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: input.role
        },
        { tx }
      );
      return assignment;
    });
  }

  async updateCareAssignment(
    actor: AuthenticatedUser,
    id: string,
    input: { isActive: boolean },
    requestId: string
  ) {
    const existing = await this.prisma.careAssignment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Care assignment not found');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.careAssignment.update({
        where: { id },
        data: {
          isActive: input.isActive,
          endedAt: input.isActive ? null : new Date()
        }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'CARE_ASSIGNMENT_UPDATE',
          resourceType: 'CARE_ASSIGNMENT',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: input.isActive ? 'ACTIVATED' : 'ENDED'
        },
        { tx }
      );
      return updated;
    });
  }
}

export const organizationService = new OrganizationService();
