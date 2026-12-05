import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { assertSafeTestDatabase } from '../../src/config/testDbGuard';

let testPrisma: PrismaClient | null = null;

export function getTestPrisma(): PrismaClient {
  const safeUrl = assertSafeTestDatabase(process.env.TEST_DATABASE_URL);
  process.env.DATABASE_URL = safeUrl;
  process.env.DIRECT_URL = safeUrl;

  if (!testPrisma) {
    testPrisma = new PrismaClient({
      datasources: {
        db: { url: safeUrl }
      }
    });
  }
  return testPrisma;
}

export async function resetTestDatabase(prisma: PrismaClient): Promise<void> {
  assertSafeTestDatabase(process.env.TEST_DATABASE_URL);

  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      outbox_events,
      integration_events,
      notifications,
      audit_logs,
      payments,
      invoice_items,
      invoices,
      lab_results,
      lab_orders,
      lab_tests,
      prescription_items,
      prescriptions,
      vitals,
      diagnoses,
      encounters,
      waitlists,
      appointments,
      provider_availabilities,
      consents,
      care_assignments,
      patients,
      providers,
      staff,
      departments,
      refresh_sessions,
      users
    RESTART IDENTITY CASCADE;
  `);
}

export async function closeTestPrisma(): Promise<void> {
  if (testPrisma) {
    await testPrisma.$disconnect();
    testPrisma = null;
  }
}
