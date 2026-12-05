import { Prisma, PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { getPrisma } from '../config/prisma';
import { ConflictError } from '../utils/errors';

export function hashRequestPayload(payload: unknown): string {
  const canonical = JSON.stringify(payload ?? {});
  return createHash('sha256').update(canonical).digest('hex');
}

export class IdempotencyService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async execute<T>(params: {
    actorUserId: string;
    operation: string;
    idempotencyKey: string | undefined;
    payload: unknown;
    run: (tx: Prisma.TransactionClient) => Promise<{ statusCode: number; body: T }>;
  }): Promise<{ statusCode: number; body: T; replayed: boolean }> {
    const { actorUserId, operation, idempotencyKey, payload, run } = params;

    if (!idempotencyKey) {
      const result = await this.prisma.$transaction((tx) => run(tx));
      return { ...result, replayed: false };
    }

    const requestHash = hashRequestPayload(payload);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.idempotencyRecord.findUnique({
        where: {
          actorUserId_operation_idempotencyKey: {
            actorUserId,
            operation,
            idempotencyKey
          }
        }
      });

      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new ConflictError(
            'Idempotency-Key reused with a different request payload',
            'IDEMPOTENCY_KEY_MISMATCH'
          );
        }
        return {
          statusCode: existing.statusCode,
          body: existing.responseBody as T,
          replayed: true
        };
      }

      const result = await run(tx);

      await tx.idempotencyRecord.create({
        data: {
          actorUserId,
          operation,
          idempotencyKey,
          requestHash,
          statusCode: result.statusCode,
          responseBody: result.body as Prisma.InputJsonValue,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
        }
      });

      return { ...result, replayed: false };
    });
  }
}

export const idempotencyService = new IdempotencyService();
