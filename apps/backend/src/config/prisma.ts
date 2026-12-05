import { PrismaClient } from '@prisma/client';
import { assertSafeTestDatabase } from './testDbGuard';

let prismaInstance: PrismaClient | null = null;

export function getPrisma(): PrismaClient {
  if (!prismaInstance) {
    const datasourceUrl =
      process.env.NODE_ENV === 'test'
        ? assertSafeTestDatabase(process.env.TEST_DATABASE_URL)
        : undefined;

    prismaInstance = new PrismaClient({
      ...(datasourceUrl ? { datasources: { db: { url: datasourceUrl } } } : {}),
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']
    });
  }
  return prismaInstance;
}

export async function disconnectPrisma(): Promise<void> {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
}
