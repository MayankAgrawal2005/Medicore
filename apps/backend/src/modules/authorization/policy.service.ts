import { AuditOutcome, ConsentScope, ConsentStatus, PrismaClient, UserRole } from '@prisma/client';
import { getPrisma } from '../../config/prisma';
import { AuthenticatedUser } from '../../middleware/authenticate';
import { ForbiddenError } from '../../utils/errors';
import { auditService } from '../audit/audit.service';

export class AuthorizationPolicyService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async authorizePatientProfileRead(
    actor: AuthenticatedUser,
    patientId: string,
    requestId: string
  ): Promise<'FULL_SELF' | 'CLINICAL_STAFF' | 'MINIMAL_DEMOGRAPHIC'> {
    if (actor.role === UserRole.PATIENT) {
      if (actor.patientId !== patientId) {
        await this.auditDeny(actor, 'PATIENT_PROFILE_READ', 'PATIENT', patientId, requestId, 'CROSS_PATIENT_ACCESS_DENIED');
        throw new ForbiddenError('Cannot access another patient profile');
      }
      return 'FULL_SELF';
    }

    if (actor.role === UserRole.RECEPTIONIST || actor.role === UserRole.BILLING_OFFICER) {
      return 'MINIMAL_DEMOGRAPHIC';
    }

    if (actor.role === UserRole.LAB_TECHNICIAN) {
      const hasLabOrder = await this.prisma.labOrder.findFirst({
        where: { patientId },
        select: { id: true }
      });
      if (!hasLabOrder) {
        await this.auditDeny(actor, 'PATIENT_PROFILE_READ', 'PATIENT', patientId, requestId, 'NO_LAB_ORDER_RELATIONSHIP');
        throw new ForbiddenError('No authorized laboratory order relationship for this patient');
      }
      return 'MINIMAL_DEMOGRAPHIC';
    }

    if (actor.role === UserRole.DOCTOR || actor.role === UserRole.NURSE) {
      if (!actor.staffId) {
        await this.auditDeny(actor, 'PATIENT_PROFILE_READ', 'PATIENT', patientId, requestId, 'STAFF_PROFILE_MISSING');
        throw new ForbiddenError('Staff profile required');
      }
      const assignment = await this.prisma.careAssignment.findFirst({
        where: { patientId, staffId: actor.staffId, isActive: true },
        select: { id: true }
      });
      if (!assignment) {
        await this.auditDeny(actor, 'PATIENT_PROFILE_READ', 'PATIENT', patientId, requestId, 'NO_CARE_ASSIGNMENT');
        throw new ForbiddenError('No active care assignment for this patient');
      }
      return 'CLINICAL_STAFF';
    }

    // HOSPITAL_ADMIN and any other role are denied unrestricted patient profile access
    await this.auditDeny(actor, 'PATIENT_PROFILE_READ', 'PATIENT', patientId, requestId, 'ROLE_DENIED_CLINICAL_PROFILE');
    throw new ForbiddenError('Access to patient profile denied');
  }

  async authorizeClinicalSummaryRead(
    actor: AuthenticatedUser,
    patientId: string,
    requestId: string
  ): Promise<void> {
    if (actor.role === UserRole.PATIENT) {
      if (actor.patientId !== patientId) {
        await this.auditDeny(actor, 'CLINICAL_SUMMARY_READ', 'PATIENT', patientId, requestId, 'CROSS_PATIENT_ACCESS_DENIED');
        throw new ForbiddenError('Cannot access another patient clinical summary');
      }
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'CLINICAL_SUMMARY_READ',
          resourceType: 'PATIENT',
          resourceId: patientId,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: 'SELF_ACCESS'
        },
        { requiredAudit: true }
      );
      return;
    }

    if (actor.role !== UserRole.DOCTOR && actor.role !== UserRole.NURSE) {
      await this.auditDeny(actor, 'CLINICAL_SUMMARY_READ', 'PATIENT', patientId, requestId, 'ROLE_NOT_CLINICAL');
      throw new ForbiddenError('Role is not authorized to read clinical summaries');
    }

    if (!actor.staffId) {
      await this.auditDeny(actor, 'CLINICAL_SUMMARY_READ', 'PATIENT', patientId, requestId, 'STAFF_PROFILE_MISSING');
      throw new ForbiddenError('Staff profile missing');
    }

    // 1. Check active CareAssignment
    const assignment = await this.prisma.careAssignment.findFirst({
      where: { patientId, staffId: actor.staffId, isActive: true },
      select: { id: true }
    });

    if (!assignment) {
      await this.auditDeny(actor, 'CLINICAL_SUMMARY_READ', 'PATIENT', patientId, requestId, 'NO_CARE_ASSIGNMENT');
      throw new ForbiddenError('No active care assignment for this patient');
    }

    // 2. Check active, non-revoked, non-expired Consent within scope
    const now = new Date();
    const consent = await this.prisma.consent.findFirst({
      where: {
        patientId,
        status: ConsentStatus.GRANTED,
        revokedAt: null,
        effectiveAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        AND: [
          {
            OR: [{ granteeStaffId: actor.staffId }, { granteeStaffId: null }]
          },
          {
            scope: { in: [ConsentScope.CLINICAL_SUMMARY_READ, ConsentScope.FULL_CARE] }
          }
        ]
      },
      select: { id: true }
    });

    if (!consent) {
      await this.auditDeny(actor, 'CLINICAL_SUMMARY_READ', 'PATIENT', patientId, requestId, 'CONSENT_MISSING_OR_INVALID');
      throw new ForbiddenError('Required patient consent is missing, revoked, expired, or out of scope');
    }

    // 3. Mandatory audit before releasing clinical data
    await auditService.record(
      {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'CLINICAL_SUMMARY_READ',
        resourceType: 'PATIENT',
        resourceId: patientId,
        outcome: AuditOutcome.ALLOW,
        requestId,
        reasonCode: 'CARE_ASSIGNMENT_AND_CONSENT_VERIFIED'
      },
      { requiredAudit: true }
    );
  }

  private async auditDeny(
    actor: AuthenticatedUser,
    action: string,
    resourceType: string,
    resourceId: string,
    requestId: string,
    reasonCode: string
  ): Promise<void> {
    await auditService.record({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action,
      resourceType,
      resourceId,
      outcome: AuditOutcome.DENY,
      requestId,
      reasonCode
    });
  }
}

export const authorizationPolicy = new AuthorizationPolicyService();
