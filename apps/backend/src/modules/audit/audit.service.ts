import { AuditOutcome, Prisma, PrismaClient, UserRole } from '@prisma/client';
import { getPrisma } from '../../config/prisma';
import { ServiceUnavailableError } from '../../utils/errors';

export interface AuditEventInput {
  actorUserId?: string | null;
  actorRole?: UserRole | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome: AuditOutcome;
  requestId: string;
  reasonCode?: string | null;
}

export class AuditService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  /**
   * Writes an append-only audit event.
   * For clinical access (requiredAudit = true), failure to write aborts the request
   * so protected clinical data is never released without an audit trail.
   */
  async record(
    input: AuditEventInput,
    options: { tx?: Prisma.TransactionClient; requiredAudit?: boolean } = {}
  ): Promise<void> {
    const client = options.tx ?? this.prisma;
    try {
      await client.auditLog.create({
        data: {
          actorUserId: input.actorUserId ?? null,
          actorRole: input.actorRole ?? null,
          action: input.action.slice(0, 80),
          resourceType: input.resourceType.slice(0, 64),
          resourceId: input.resourceId ? input.resourceId.slice(0, 64) : null,
          outcome: input.outcome,
          requestId: input.requestId.slice(0, 64),
          reasonCode: input.reasonCode ? input.reasonCode.slice(0, 80) : null
        }
      });
    } catch {
      if (options.requiredAudit) {
        throw new ServiceUnavailableError('Clinical access denied because audit logging failed');
      }
      // For non-blocking background/denied-login events, avoid masking the primary auth error
    }
  }

  async listLogs(params: {
    page: number;
    limit: number;
    action?: string;
    outcome?: AuditOutcome;
    resourceType?: string;
    actorUserId?: string;
    requestId?: string;
    from?: string;
    to?: string;
  }) {
    const where: Prisma.AuditLogWhereInput = {};
    if (params.action) where.action = params.action;
    if (params.outcome) where.outcome = params.outcome;
    if (params.resourceType) where.resourceType = params.resourceType;
    if (params.actorUserId) where.actorUserId = params.actorUserId;
    if (params.requestId) where.requestId = params.requestId;
    if (params.from || params.to) {
      where.createdAt = {
        ...(params.from ? { gte: new Date(params.from) } : {}),
        ...(params.to ? { lte: new Date(params.to) } : {})
      };
    }

    const skip = (params.page - 1) * params.limit;

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: params.limit,
        select: {
          id: true,
          actorUserId: true,
          actorRole: true,
          action: true,
          resourceType: true,
          resourceId: true,
          outcome: true,
          requestId: true,
          reasonCode: true,
          createdAt: true
        }
      }),
      this.prisma.auditLog.count({ where })
    ]);

    return {
      items,
      pagination: {
        page: params.page,
        limit: params.limit,
        total,
        totalPages: Math.ceil(total / params.limit)
      }
    };
  }
}

export const auditService = new AuditService();
