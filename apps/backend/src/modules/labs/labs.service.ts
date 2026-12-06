import { AuditOutcome, LabOrderStatus, Prisma, PrismaClient, UserRole } from '@prisma/client';
import { getPrisma } from '../../config/prisma';
import { AuthenticatedUser } from '../../middleware/authenticate';
import { createInAppNotification } from '../../services/notification.service';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError
} from '../../utils/errors';
import { auditService } from '../audit/audit.service';
import { authorizationPolicy } from '../authorization/policy.service';

export class LabsService {
  private labTestsCache: { data: Awaited<ReturnType<PrismaClient['labTest']['findMany']>>; expiresAt: number } | null = null;
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async listLabTests() {
    if (process.env.NODE_ENV !== 'test' && this.labTestsCache && this.labTestsCache.expiresAt > Date.now()) {
      return this.labTestsCache.data;
    }
    const items = await this.prisma.labTest.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' }
    });
    if (process.env.NODE_ENV !== 'test') {
      this.labTestsCache = { data: items, expiresAt: Date.now() + 60_000 };
    }
    return items;
  }

  async listLabOrders(actor: AuthenticatedUser, page: number, limit: number, status?: LabOrderStatus) {
    const skip = (page - 1) * limit;
    const where: Prisma.LabOrderWhereInput = {};
    if (status) where.status = status;

    if (actor.role === UserRole.PATIENT) {
      where.patientId = actor.patientId ?? '__none__';
    } else if (actor.role === UserRole.DOCTOR) {
      const prov = await this.prisma.provider.findUnique({ where: { staffId: actor.staffId ?? '__none__' } });
      where.orderedByProviderId = prov?.id ?? '__none__';
    } else if (actor.role === UserRole.LAB_TECHNICIAN) {
      where.OR = [{ assignedToStaffId: actor.staffId }, { assignedToStaffId: null }];
    } else {
      throw new ForbiddenError('Role is not authorized to list lab orders');
    }

    const [items, total] = await Promise.all([
      this.prisma.labOrder.findMany({
        where,
        orderBy: { orderedAt: 'desc' },
        skip,
        take: limit,
        include: {
          labTest: true,
          patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
          orderedByProvider: {
            select: {
              id: true,
              specialty: true,
              department: { select: { id: true, name: true, code: true } },
              staff: { select: { firstName: true, lastName: true } }
            }
          },
          encounter: { select: { id: true, chiefComplaint: true, startedAt: true } },
          assignedToStaff: { select: { id: true, firstName: true, lastName: true } },
          results: {
            where: actor.role === UserRole.PATIENT ? { publishedAt: { not: null } } : undefined
          }
        }
      }),
      this.prisma.labOrder.count({ where })
    ]);

    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async getLabOrderById(actor: AuthenticatedUser, id: string, requestId: string) {
    const order = await this.prisma.labOrder.findUnique({
      where: { id },
      include: {
        labTest: true,
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        orderedByProvider: {
          select: {
            id: true,
            staffId: true,
            specialty: true,
            department: { select: { id: true, name: true, code: true } },
            staff: { select: { firstName: true, lastName: true } }
          }
        },
        encounter: { select: { id: true, chiefComplaint: true, startedAt: true } },
        results: {
          where: actor.role === UserRole.PATIENT ? { publishedAt: { not: null } } : undefined
        }
      }
    });
    if (!order) throw new NotFoundError('Lab order not found');

    if (actor.role === UserRole.LAB_TECHNICIAN) {
      if (order.assignedToStaffId && order.assignedToStaffId !== actor.staffId) {
        throw new ForbiddenError('Lab order is assigned to another technician');
      }
      return order;
    }

    await authorizationPolicy.authorizeClinicalSummaryRead(actor, order.patientId, requestId);
    return order;
  }

  async createLabOrder(
    actor: AuthenticatedUser,
    input: { encounterId: string; labTestId: string; priority?: string },
    requestId: string
  ) {
    if (actor.role !== UserRole.DOCTOR || !actor.staffId) {
      throw new ForbiddenError('Only doctors can create lab orders');
    }

    const [encounter, labTest] = await Promise.all([
      this.prisma.encounter.findUnique({ where: { id: input.encounterId }, include: { provider: true } }),
      this.prisma.labTest.findUnique({ where: { id: input.labTestId } })
    ]);
    if (!encounter) throw new NotFoundError('Encounter not found');
    if (encounter.provider.staffId !== actor.staffId) {
      throw new ForbiddenError('Not the owning provider for this encounter');
    }
    if (!labTest || !labTest.isActive) throw new NotFoundError('Active lab test not found');

    await authorizationPolicy.authorizeClinicalSummaryRead(actor, encounter.patientId, requestId);

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.labOrder.create({
        data: {
          encounterId: encounter.id,
          patientId: encounter.patientId, // Authoritatively derived from Encounter
          orderedByProviderId: encounter.providerId,
          labTestId: labTest.id,
          status: LabOrderStatus.ORDERED,
          priority: input.priority?.trim().toUpperCase() ?? 'ROUTINE'
        },
        include: { labTest: true }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'LAB_ORDER_CREATE',
          resourceType: 'LAB_ORDER',
          resourceId: order.id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return order;
    });
  }

  async claimLabOrder(actor: AuthenticatedUser, id: string, requestId: string) {
    if (actor.role !== UserRole.LAB_TECHNICIAN || !actor.staffId) {
      throw new ForbiddenError('Only lab technicians can claim lab orders');
    }
    const result = await this.prisma.labOrder.updateMany({
      where: {
        id,
        status: { in: [LabOrderStatus.ORDERED, LabOrderStatus.COLLECTED] },
        OR: [{ assignedToStaffId: null }, { assignedToStaffId: actor.staffId }]
      },
      data: { assignedToStaffId: actor.staffId }
    });
    if (result.count === 0) {
      throw new ConflictError('Lab order is already claimed by another technician or cannot be claimed');
    }
    await auditService.record({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'LAB_ORDER_CLAIM',
      resourceType: 'LAB_ORDER',
      resourceId: id,
      outcome: AuditOutcome.ALLOW,
      requestId
    });
    return this.prisma.labOrder.findUniqueOrThrow({ where: { id } });
  }

  async collectSample(actor: AuthenticatedUser, id: string, requestId: string) {
    if (actor.role !== UserRole.LAB_TECHNICIAN && actor.role !== UserRole.NURSE) {
      throw new ForbiddenError('Only lab technicians or nurses can mark sample collection');
    }
    const order = await this.prisma.labOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundError('Lab order not found');
    if (order.status !== LabOrderStatus.ORDERED) {
      throw new ConflictError(`Cannot collect sample in status ${order.status}`, 'INVALID_WORKFLOW_TRANSITION');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.labOrder.update({
        where: { id },
        data: { status: LabOrderStatus.COLLECTED }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'LAB_ORDER_COLLECT',
          resourceType: 'LAB_ORDER',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return updated;
    });
  }

  async startProcessing(actor: AuthenticatedUser, id: string, requestId: string) {
    if (actor.role !== UserRole.LAB_TECHNICIAN || !actor.staffId) {
      throw new ForbiddenError('Only lab technicians can start lab processing');
    }
    const order = await this.prisma.labOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundError('Lab order not found');
    if (order.status !== LabOrderStatus.COLLECTED) {
      throw new ConflictError(`Cannot start processing in status ${order.status}`, 'INVALID_WORKFLOW_TRANSITION');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.labOrder.update({
        where: { id },
        data: {
          status: LabOrderStatus.IN_PROGRESS,
          assignedToStaffId: actor.staffId
        }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'LAB_ORDER_START_PROCESSING',
          resourceType: 'LAB_ORDER',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return updated;
    });
  }

  async enterResult(
    actor: AuthenticatedUser,
    orderId: string,
    input: { resultValue: string; unit: string; isAbnormal?: boolean; notes?: string },
    requestId: string
  ) {
    if (actor.role !== UserRole.LAB_TECHNICIAN || !actor.staffId) {
      throw new ForbiddenError('Only lab technicians can enter lab results');
    }
    const order = await this.prisma.labOrder.findUnique({
      where: { id: orderId },
      include: { labTest: true }
    });
    if (!order) throw new NotFoundError('Lab order not found');
    if (order.assignedToStaffId && order.assignedToStaffId !== actor.staffId) {
      throw new ForbiddenError('Lab order is assigned to another technician');
    }
    if (order.status !== LabOrderStatus.IN_PROGRESS) {
      throw new ConflictError(`Order must be IN_PROGRESS to enter results (current: ${order.status})`, 'INVALID_WORKFLOW_TRANSITION');
    }
    if (input.unit.trim() !== order.labTest.unit) {
      throw new BadRequestError(`Result unit "${input.unit}" does not match test metadata unit "${order.labTest.unit}"`, 'INVALID_UNIT');
    }

    return this.prisma.$transaction(async (tx) => {
      const result = await tx.labResult.create({
        data: {
          labOrderId: order.id,
          patientId: order.patientId, // Authoritatively derived from LabOrder
          enteredByStaffId: actor.staffId!,
          resultValue: input.resultValue.trim(),
          unit: input.unit.trim(),
          isAbnormal: input.isAbnormal ?? false,
          notes: input.notes?.trim()
        }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'LAB_RESULT_ENTER',
          resourceType: 'LAB_RESULT',
          resourceId: result.id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return result;
    });
  }

  async updateUnpublishedResult(
    actor: AuthenticatedUser,
    orderId: string,
    resultId: string,
    input: { resultValue?: string; isAbnormal?: boolean; notes?: string },
    requestId: string
  ) {
    if (actor.role !== UserRole.LAB_TECHNICIAN || !actor.staffId) {
      throw new ForbiddenError('Only lab technicians can update lab results');
    }
    const result = await this.prisma.labResult.findFirst({
      where: { id: resultId, labOrderId: orderId },
      include: { labOrder: true }
    });
    if (!result) throw new NotFoundError('Lab result not found');
    if (result.labOrder.assignedToStaffId && result.labOrder.assignedToStaffId !== actor.staffId) {
      throw new ForbiddenError('Not assigned to this lab order');
    }
    if (result.publishedAt !== null) {
      throw new ConflictError('Published lab results cannot be modified', 'RESULT_ALREADY_PUBLISHED');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.labResult.update({
        where: { id: resultId },
        data: {
          resultValue: input.resultValue?.trim(),
          isAbnormal: input.isAbnormal,
          notes: input.notes?.trim(),
          verifiedAt: null, // Reset verification on edit
          verifiedByStaffId: null
        }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'LAB_RESULT_UPDATE',
          resourceType: 'LAB_RESULT',
          resourceId: resultId,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return updated;
    });
  }

  async verifyOrderResults(actor: AuthenticatedUser, orderId: string, requestId: string) {
    if (actor.role !== UserRole.LAB_TECHNICIAN || !actor.staffId) {
      throw new ForbiddenError('Only lab technicians can verify lab results');
    }
    const order = await this.prisma.labOrder.findUnique({
      where: { id: orderId },
      include: { results: true }
    });
    if (!order) throw new NotFoundError('Lab order not found');
    if (order.status !== LabOrderStatus.IN_PROGRESS) {
      throw new ConflictError(`Cannot verify order in status ${order.status}`, 'INVALID_WORKFLOW_TRANSITION');
    }
    if (order.results.length === 0) {
      throw new BadRequestError('At least one lab result must be entered before verification');
    }

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.labResult.updateMany({
        where: { labOrderId: orderId, publishedAt: null },
        data: { verifiedAt: now, verifiedByStaffId: actor.staffId }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'LAB_RESULT_VERIFY',
          resourceType: 'LAB_ORDER',
          resourceId: orderId,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return tx.labOrder.findUnique({ where: { id: orderId }, include: { results: true } });
    });
  }

  async publishOrderResults(actor: AuthenticatedUser, orderId: string, requestId: string) {
    if (actor.role !== UserRole.LAB_TECHNICIAN || !actor.staffId) {
      throw new ForbiddenError('Only lab technicians can publish lab results');
    }
    const order = await this.prisma.labOrder.findUnique({
      where: { id: orderId },
      include: { results: true, patient: true }
    });
    if (!order) throw new NotFoundError('Lab order not found');
    if (order.status !== LabOrderStatus.IN_PROGRESS) {
      throw new ConflictError(`Cannot publish order in status ${order.status}`, 'INVALID_WORKFLOW_TRANSITION');
    }
    if (order.results.length === 0 || order.results.some((r) => r.verifiedAt === null)) {
      throw new ConflictError('All lab results must be verified before publication', 'UNVERIFIED_RESULTS');
    }

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.labResult.updateMany({
        where: { labOrderId: orderId, publishedAt: null },
        data: { publishedAt: now }
      });
      const updated = await tx.labOrder.update({
        where: { id: orderId },
        data: { status: LabOrderStatus.COMPLETED },
        include: { results: true }
      });
      await createInAppNotification(tx, {
        userId: order.patient.userId,
        subject: 'Laboratory Result Published',
        bodyPreview: 'A synthetic laboratory result is now available in your portal.'
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'LAB_RESULT_PUBLISH',
          resourceType: 'LAB_ORDER',
          resourceId: orderId,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return updated;
    });
  }

  async cancelLabOrder(actor: AuthenticatedUser, orderId: string, requestId: string) {
    if (actor.role !== UserRole.DOCTOR && actor.role !== UserRole.LAB_TECHNICIAN) {
      throw new ForbiddenError('Only doctors or lab technicians can cancel lab orders');
    }
    const order = await this.prisma.labOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundError('Lab order not found');
    if (order.status === LabOrderStatus.COMPLETED || order.status === LabOrderStatus.CANCELLED) {
      throw new ConflictError(`Cannot cancel lab order in status ${order.status}`);
    }

    return this.prisma.$transaction(async (tx) => {
      const cancelled = await tx.labOrder.update({
        where: { id: orderId },
        data: { status: LabOrderStatus.CANCELLED }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'LAB_ORDER_CANCEL',
          resourceType: 'LAB_ORDER',
          resourceId: orderId,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return cancelled;
    });
  }
}

export const labsService = new LabsService();
