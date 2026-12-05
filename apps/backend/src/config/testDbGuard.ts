/**
 * Safety guard preventing destructive test operations against Supabase or non-test databases.
 */
export function assertSafeTestDatabase(databaseUrl: string | undefined): string {
  if (!databaseUrl) {
    throw new Error('TEST_DATABASE_URL is not configured. Refusing to run database tests.');
  }

  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('TEST_DATABASE_URL is not a valid URL.');
  }

  const host = parsed.hostname.toLowerCase();
  const dbName = parsed.pathname.replace(/^\//, '').toLowerCase();

  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === 'postgres-test';
  const isSupabaseHost = host.includes('supabase.co') || host.includes('supabase.com') || host.includes('pooler.supabase');
  const hasTestName = dbName.includes('test');

  if (isSupabaseHost) {
    throw new Error(
      `SAFETY GUARD VIOLATION: Refusing to run destructive tests against cloud Supabase host (${host}).`
    );
  }

  if (!isLocalHost || !hasTestName) {
    throw new Error(
      `SAFETY GUARD VIOLATION: TEST_DATABASE_URL must target a local host and a "*test*" database name (got host="${host}", db="${dbName}").`
    );
  }

  return databaseUrl;
}
