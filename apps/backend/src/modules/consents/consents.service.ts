import { AuditOutcome, ConsentScope, ConsentStatus, PrismaClient, UserRole } from '@prisma/client';
import { getPrisma } from '../../config/prisma';
import { AuthenticatedUser } from '../../middleware/authenticate';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { auditService } from '../audit/audit.service';

export interface CreateConsentInput {
  granteeStaffId?: string | null;
  scope: ConsentScope;
  purpose: string;
  expiresAt?: string;
}

export class ConsentsService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async listConsents(actor: AuthenticatedUser, page: number, limit: number) {
    const skip = (page - 1) * limit;

    if (actor.role === UserRole.PATIENT) {
      if (!actor.patientId) {
        throw new ForbiddenError('Patient profile required');
      }
      const where = { patientId: actor.patientId };
      const [items, total] = await Promise.all([
        this.prisma.consent.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit,
          select: {
            id: true,
            patientId: true,
            granteeStaffId: true,
            scope: true,
            status: true,
            purpose: true,
            effectiveAt: true,
            expiresAt: true,
            revokedAt: true,
            createdAt: true,
            updatedAt: true
          }
        }),
        this.prisma.consent.count({ where })
      ]);
      return {
        items,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      };
    }

    if ((actor.role === UserRole.DOCTOR || actor.role === UserRole.NURSE) && actor.staffId) {
      const where = { granteeStaffId: actor.staffId };
      const [items, total] = await Promise.all([
        this.prisma.consent.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit,
          select: {
            id: true,
            patientId: true,
            granteeStaffId: true,
            scope: true,
            status: true,
            purpose: true,
            effectiveAt: true,
            expiresAt: true,
            revokedAt: true,
            createdAt: true
          }
        }),
        this.prisma.consent.count({ where })
      ]);
      return {
        items,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      };
    }

    throw new ForbiddenError('Not authorized to list consents');
  }

  async createConsent(actor: AuthenticatedUser, input: CreateConsentInput, requestId: string) {
    if (actor.role !== UserRole.PATIENT || !actor.patientId) {
      await auditService.record({
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'CONSENT_GRANT',
        resourceType: 'CONSENT',
        outcome: AuditOutcome.DENY,
        requestId,
        reasonCode: 'ONLY_PATIENT_CAN_GRANT_CONSENT'
      });
      throw new ForbiddenError('Only patients can grant consent');
    }

    let expiresAt: Date | null = null;
    if (input.expiresAt) {
      expiresAt = new Date(input.expiresAt);
      if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
        throw new BadRequestError('expiresAt must be a valid future ISO timestamp');
      }
    }

    if (input.granteeStaffId) {
      const staff = await this.prisma.staff.findUnique({
        where: { id: input.granteeStaffId },
        select: { id: true, isActive: true }
      });
      if (!staff || !staff.isActive) {
        throw new BadRequestError('Specified grantee staff member does not exist or is inactive');
      }
    }

    const consent = await this.prisma.$transaction(async (tx) => {
      const created = await tx.consent.create({
        data: {
          patientId: actor.patientId!,
          granteeStaffId: input.granteeStaffId ?? null,
          scope: input.scope,
          status: ConsentStatus.GRANTED,
          purpose: input.purpose.trim(),
          effectiveAt: new Date(),
          expiresAt
        }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'CONSENT_GRANT',
          resourceType: 'CONSENT',
          resourceId: created.id,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: 'CONSENT_CREATED'
        },
        { tx }
      );

      return created;
    });

    return consent;
  }

  async revokeConsent(actor: AuthenticatedUser, consentId: string, requestId: string) {
    const existing = await this.prisma.consent.findUnique({
      where: { id: consentId }
    });

    if (!existing) {
      throw new NotFoundError('Consent record not found');
    }

    if (actor.role !== UserRole.PATIENT || actor.patientId !== existing.patientId) {
      await auditService.record({
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'CONSENT_REVOKE',
        resourceType: 'CONSENT',
        resourceId: consentId,
        outcome: AuditOutcome.DENY,
        requestId,
        reasonCode: 'NOT_CONSENT_OWNER'
      });
      throw new ForbiddenError('Only the owning patient can revoke this consent');
    }

    if (existing.status === ConsentStatus.REVOKED) {
      return existing;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.consent.update({
        where: { id: consentId },
        data: {
          status: ConsentStatus.REVOKED,
          revokedAt: new Date()
        }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'CONSENT_REVOKE',
          resourceType: 'CONSENT',
          resourceId: revoked.id,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: 'CONSENT_REVOKED'
        },
        { tx }
      );

      return revoked;
    });

    return updated;
  }
}

export const consentsService = new ConsentsService();
