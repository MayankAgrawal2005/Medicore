import crypto from 'node:crypto';
import { getEnv } from '../../config/env';
import { UnauthorizedError } from '../../utils/errors';

const MAX_REPLAY_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

export function signWebhookPayload(payloadString: string, timestampMs: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${timestampMs}.${payloadString}`)
    .digest('hex');
}

export function verifyWebhookSignature(
  payloadString: string,
  timestampHeader: string | undefined,
  signatureHeader: string | undefined
): void {
  const env = getEnv();
  const secret = env.WEBHOOK_SIGNING_SECRET;
  if (!secret) {
    throw new UnauthorizedError('Webhook signing secret not configured', 'WEBHOOK_NOT_CONFIGURED');
  }

  if (!timestampHeader || !signatureHeader) {
    throw new UnauthorizedError('Missing webhook signature or timestamp', 'INVALID_WEBHOOK_SIGNATURE');
  }

  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > MAX_REPLAY_WINDOW_MS) {
    throw new UnauthorizedError('Webhook timestamp expired or invalid', 'WEBHOOK_REPLAY_REJECTED');
  }

  const expected = signWebhookPayload(payloadString, timestampHeader, secret);
  const bufA = Buffer.from(signatureHeader);
  const bufB = Buffer.from(expected);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    throw new UnauthorizedError('Invalid webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
  }
}
