import { NotificationChannel, NotificationStatus, Prisma } from '@prisma/client';

export async function createInAppNotification(
  tx: Prisma.TransactionClient,
  params: {
    userId: string;
    subject: string;
    bodyPreview: string;
  }
): Promise<void> {
  await tx.notification.create({
    data: {
      userId: params.userId,
      channel: NotificationChannel.IN_APP,
      subject: params.subject.slice(0, 160),
      bodyPreview: params.bodyPreview.slice(0, 255),
      status: NotificationStatus.SENT,
      sentAt: new Date()
    }
  });
}
