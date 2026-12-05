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
  NotFoundError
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

  private async sendStaffInvitationEmail(params: {
    to: string;
    fullName: string;
    role: UserRole;
    rawToken: string;
  }): Promise<boolean> {
    const env = getEnv();
    const isSandboxHost = ['127.0.0.1', 'localhost', 'mailpit'].includes(env.SMTP_HOST.toLowerCase());
    if (!isSandboxHost && !env.EMAIL_EXTERNAL_ENABLED) {
      return false;
    }

    const setupUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/activate?token=${encodeURIComponent(params.rawToken)}`;
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      tls: { rejectUnauthorized: true },
      ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {})
    });

    try {
      await transporter.sendMail({
        from: `"${env.SMTP_FROM_NAME}" <${env.SMTP_FROM}>`,
        to: params.to,
        subject: 'MediCore — Activate Your Staff Account',
        text: [
          `Hello ${params.fullName},`,
          '',
          `A MediCore staff account has been created for you.`,
          `Registered Email: ${params.to}`,
          `Assigned Role: ${params.role.replace(/_/g, ' ')}`,
          '',
          `Set your password using this single-use link (valid for ${env.INVITATION_TOKEN_TTL_HOURS} hours):`,
          setupUrl,
          '',
          'MediCore — Educational healthcare simulation. All records and transactions are simulated.'
        ].join('\n')
      });
      return true;
    } catch {
      return false;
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
          isActive: true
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
          isActive: true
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
    if (rawInviteToken) {
      emailDelivered = await this.sendStaffInvitationEmail({
        to: normalizedEmail,
        fullName: `${created.staff.firstName} ${created.staff.lastName}`,
        role: input.role,
        rawToken: rawInviteToken
      });
      if (!emailDelivered) {
        await this.prisma.staff.update({
          where: { id: created.staff.id },
          data: { inviteStatus: 'EMAIL_FAILED' }
        });
      }
    }

    return { ...created, emailDelivered };
  }

  async resendStaffInvite(actor: AuthenticatedUser, staffId: string, requestId: string) {
    const staff = await this.prisma.staff.findUnique({
      where: { id: staffId },
      include: { user: { select: { id: true, email: true, role: true, isActive: true } } }
    });
    if (!staff) throw new NotFoundError('Staff member not found');
    if (!staff.isActive || !staff.user.isActive) {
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

    const emailDelivered = await this.sendStaffInvitationEmail({
      to: staff.user.email,
      fullName: `${staff.firstName} ${staff.lastName}`,
      role: staff.user.role,
      rawToken
    });

    if (!emailDelivered) {
      await this.prisma.staff.update({
        where: { id: staff.id },
        data: { inviteStatus: 'EMAIL_FAILED' }
      });
    }

    return { staffId: staff.id, emailDelivered };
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
      const updatedStaff = await tx.staff.update({
        where: { id: staffId },
        data: {
          departmentId: input.departmentId,
          firstName: input.firstName?.trim(),
          lastName: input.lastName?.trim(),
          phone: input.phone?.trim(),
          isActive: input.isActive
        }
      });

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
          staff: { select: { id: true, firstName: true, lastName: true } }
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
      return updated;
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

    return { providerId, date: dateIso, timezone: displayZone, slots };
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
