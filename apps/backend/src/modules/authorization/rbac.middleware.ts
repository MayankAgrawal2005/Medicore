import { AuditOutcome, UserRole } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../utils/errors';
import { auditService } from '../audit/audit.service';

export function requireRoles(allowedRoles: UserRole[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const actor = req.authUser;
    if (!actor) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (!allowedRoles.includes(actor.role)) {
      await auditService.record({
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'RBAC_DENIED',
        resourceType: 'ENDPOINT',
        resourceId: req.originalUrl,
        outcome: AuditOutcome.DENY,
        requestId: req.requestId,
        reasonCode: 'ROLE_NOT_PERMITTED'
      });
      next(new ForbiddenError('Insufficient role permissions'));
      return;
    }

    next();
  };
}
