import { AuditOutcome, PrismaClient, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomUUID } from 'node:crypto';
import { getPrisma } from '../../config/prisma';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError
} from '../../utils/errors';
import { auditService } from '../audit/audit.service';
import {
  hashRefreshToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken
} from './token.service';

const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days max session lifetime

export interface RegisterPatientInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: string;
  phone?: string;
  role?: string;
}

export interface LoginInput {
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}

export class AuthService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async registerPatient(input: RegisterPatientInput, requestId: string) {
    // Reject any attempt to self-assign privileged roles
    if (input.role && input.role !== UserRole.PATIENT) {
      await auditService.record({
        action: 'AUTH_REGISTER_PRIVILEGE_ESCALATION',
        resourceType: 'USER',
        outcome: AuditOutcome.DENY,
        requestId,
        reasonCode: 'PRIVILEGED_ROLE_REJECTED'
      });
      throw new ForbiddenError('Public registration is restricted to PATIENT accounts');
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const dob = new Date(input.dateOfBirth);
    if (Number.isNaN(dob.getTime())) {
      throw new BadRequestError('Invalid date of birth');
    }

    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true }
    });
    if (existing) {
      throw new ConflictError('An account with this email already exists', 'EMAIL_EXISTS');
    }

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1
    });

    const mrn = `MRN-${randomUUID().slice(0, 8).toUpperCase()}`;

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          role: UserRole.PATIENT,
          isActive: true
        },
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true
        }
      });

      const patient = await tx.patient.create({
        data: {
          userId: user.id,
          mrn,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          dateOfBirth: dob,
          gender: input.gender.trim(),
          phone: input.phone?.trim()
        },
        select: {
          id: true,
          mrn: true,
          firstName: true,
          lastName: true
        }
      });

      await auditService.record(
        {
          actorUserId: user.id,
          actorRole: user.role,
          action: 'AUTH_REGISTER',
          resourceType: 'PATIENT',
          resourceId: patient.id,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: 'PATIENT_REGISTERED'
        },
        { tx }
      );

      return { user, patient };
    });

    return created;
  }

  async login(input: LoginInput, requestId: string) {
    const normalizedEmail = input.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        role: true,
        isActive: true
      }
    });

    if (!user) {
      await auditService.record({
        action: 'AUTH_LOGIN',
        resourceType: 'SESSION',
        outcome: AuditOutcome.DENY,
        requestId,
        reasonCode: 'INVALID_CREDENTIALS'
      });
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (!user.isActive) {
      await auditService.record({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'AUTH_LOGIN',
        resourceType: 'SESSION',
        outcome: AuditOutcome.DENY,
        requestId,
        reasonCode: 'ACCOUNT_INACTIVE'
      });
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const validPassword = await argon2.verify(user.passwordHash, input.password);
    if (!validPassword) {
      await auditService.record({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'AUTH_LOGIN',
        resourceType: 'SESSION',
        outcome: AuditOutcome.DENY,
        requestId,
        reasonCode: 'INVALID_CREDENTIALS'
      });
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const sessionId = randomUUID();
    const familyId = randomUUID();
    const expiresAt = new Date(Date.now() + REFRESH_TTL_SECONDS * 1000);

    const accessToken = signAccessToken(user.id, user.role);
    const refreshToken = signRefreshToken(user.id, sessionId, familyId, REFRESH_TTL_SECONDS);
    const tokenHash = hashRefreshToken(refreshToken);

    await this.prisma.$transaction(async (tx) => {
      await tx.refreshSession.create({
        data: {
          id: sessionId,
          userId: user.id,
          familyId,
          tokenHash,
          expiresAt,
          ipAddress: input.ipAddress?.slice(0, 64),
          userAgent: input.userAgent?.slice(0, 512)
        }
      });

      await auditService.record(
        {
          actorUserId: user.id,
          actorRole: user.role,
          action: 'AUTH_LOGIN',
          resourceType: 'SESSION',
          resourceId: sessionId,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: 'LOGIN_SUCCESS'
        },
        { tx }
      );
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role
      },
      accessToken,
      refreshToken,
      expiresAt
    };
  }

  async refresh(rawRefreshToken: string, requestId: string, meta?: { ipAddress?: string; userAgent?: string }) {
    const payload = verifyRefreshToken(rawRefreshToken);
    const tokenHash = hashRefreshToken(rawRefreshToken);

    const existingSession = await this.prisma.refreshSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: { id: true, email: true, role: true, isActive: true }
        }
      }
    });

    if (!existingSession) {
      await auditService.record({
        actorUserId: payload.sub,
        action: 'AUTH_REFRESH',
        resourceType: 'SESSION',
        resourceId: payload.sid,
        outcome: AuditOutcome.DENY,
        requestId,
        reasonCode: 'SESSION_NOT_FOUND'
      });
      throw new UnauthorizedError('Invalid refresh session', 'INVALID_REFRESH_SESSION');
    }

    // Reuse detection: if session was already revoked, revoke entire family immediately
    if (existingSession.revokedAt !== null) {
      await this.prisma.$transaction(async (tx) => {
        await tx.refreshSession.updateMany({
          where: { familyId: existingSession.familyId, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'TOKEN_REUSE_DETECTED' }
        });
        await auditService.record(
          {
            actorUserId: existingSession.userId,
            actorRole: existingSession.user.role,
            action: 'AUTH_REFRESH_REUSE_DETECTED',
            resourceType: 'SESSION_FAMILY',
            resourceId: existingSession.familyId,
            outcome: AuditOutcome.DENY,
            requestId,
            reasonCode: 'REFRESH_TOKEN_REUSE'
          },
          { tx }
        );
      });
      throw new UnauthorizedError('Refresh token reuse detected. Session family revoked.', 'TOKEN_REUSE_DETECTED');
    }

    if (existingSession.expiresAt <= new Date() || !existingSession.user.isActive) {
      await auditService.record({
        actorUserId: existingSession.userId,
        actorRole: existingSession.user.role,
        action: 'AUTH_REFRESH',
        resourceType: 'SESSION',
        resourceId: existingSession.id,
        outcome: AuditOutcome.DENY,
        requestId,
        reasonCode: existingSession.user.isActive ? 'SESSION_EXPIRED' : 'ACCOUNT_INACTIVE'
      });
      throw new UnauthorizedError('Refresh session expired or account inactive', 'SESSION_EXPIRED');
    }

    const remainingSeconds = Math.max(
      1,
      Math.floor((existingSession.expiresAt.getTime() - Date.now()) / 1000)
    );
    const newSessionId = randomUUID();
    const newAccessToken = signAccessToken(existingSession.user.id, existingSession.user.role);
    const newRefreshToken = signRefreshToken(
      existingSession.user.id,
      newSessionId,
      existingSession.familyId,
      remainingSeconds
    );
    const newTokenHash = hashRefreshToken(newRefreshToken);

    // Atomic rotation inside transaction to handle concurrent refresh attempts safely
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.refreshSession.updateMany({
        where: { id: existingSession.id, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokedReason: 'ROTATED',
          replacedByTokenId: newSessionId
        }
      });

      if (updated.count === 0) {
        // Concurrent request already rotated this token; revoke family
        await tx.refreshSession.updateMany({
          where: { familyId: existingSession.familyId, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'CONCURRENT_REFRESH_CONFLICT' }
        });
        throw new UnauthorizedError('Refresh token already used', 'TOKEN_REUSE_DETECTED');
      }

      await tx.refreshSession.create({
        data: {
          id: newSessionId,
          userId: existingSession.user.id,
          familyId: existingSession.familyId,
          tokenHash: newTokenHash,
          expiresAt: existingSession.expiresAt, // Preserve original max session lifetime
          ipAddress: meta?.ipAddress?.slice(0, 64),
          userAgent: meta?.userAgent?.slice(0, 512)
        }
      });

      await auditService.record(
        {
          actorUserId: existingSession.user.id,
          actorRole: existingSession.user.role,
          action: 'AUTH_REFRESH',
          resourceType: 'SESSION',
          resourceId: newSessionId,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: 'TOKEN_ROTATED'
        },
        { tx }
      );
    });

    return {
      user: {
        id: existingSession.user.id,
        email: existingSession.user.email,
        role: existingSession.user.role
      },
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      expiresAt: existingSession.expiresAt
    };
  }

  async logout(rawRefreshToken: string | undefined, actorUserId: string | undefined, requestId: string) {
    if (!rawRefreshToken) {
      return;
    }

    const tokenHash = hashRefreshToken(rawRefreshToken);
    const session = await this.prisma.refreshSession.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, familyId: true, revokedAt: true }
    });

    if (session && !session.revokedAt) {
      await this.prisma.$transaction(async (tx) => {
        await tx.refreshSession.updateMany({
          where: { familyId: session.familyId, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'USER_LOGOUT' }
        });

        await auditService.record(
          {
            actorUserId: actorUserId ?? session.userId,
            action: 'AUTH_LOGOUT',
            resourceType: 'SESSION_FAMILY',
            resourceId: session.familyId,
            outcome: AuditOutcome.ALLOW,
            requestId,
            reasonCode: 'LOGOUT_SUCCESS'
          },
          { tx }
        );
      });
    }
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        patient: {
          select: {
            id: true,
            mrn: true,
            firstName: true,
            lastName: true
          }
        },
        staff: {
          select: {
            id: true,
            employeeCode: true,
            firstName: true,
            lastName: true,
            departmentId: true
          }
        }
      }
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedError('Account not found or inactive');
    }

    return user;
  }

  async activateStaffAccount(rawToken: string, newPassword: string, requestId: string) {
    const tokenHash = createHash('sha256').update(rawToken.trim()).digest('hex');
    const record = await this.prisma.staffActivationToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            role: true,
            isActive: true,
            staff: { select: { id: true, isActive: true, inviteStatus: true } }
          }
        }
      }
    });

    if (!record || record.usedAt !== null || record.expiresAt <= new Date()) {
      throw new UnauthorizedError('Activation link is invalid or has expired');
    }
    const staffRecord = record.user.staff;
    const pendingStatuses = ['PENDING_ACTIVATION', 'PENDING_INVITATION', 'DELIVERY_UNCERTAIN', 'EMAIL_FAILED'];
    const isPendingStaff = staffRecord ? pendingStatuses.includes(staffRecord.inviteStatus) : false;
    if (staffRecord?.inviteStatus === 'INACTIVE' || (!record.user.isActive && !isPendingStaff)) {
      throw new UnauthorizedError('Staff account is deactivated');
    }

    const passwordHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1
    });

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.staffActivationToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() }
      });
      if (claimed.count === 0) {
        throw new UnauthorizedError('Activation link has already been used');
      }

      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash, isActive: true }
      });

      if (record.user.staff) {
        await tx.staff.update({
          where: { id: record.user.staff.id },
          data: { inviteStatus: 'ACTIVE', isActive: true }
        });
      }

      await auditService.record(
        {
          actorUserId: record.userId,
          actorRole: record.user.role,
          action: 'STAFF_ACCOUNT_ACTIVATED',
          resourceType: 'USER',
          resourceId: record.userId,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: 'ACTIVATION_COMPLETED'
        },
        { tx }
      );
    });

    return { activated: true, email: record.user.email, role: record.user.role };
  }
}

export const authService = new AuthService();
