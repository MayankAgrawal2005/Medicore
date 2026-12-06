import 'dotenv/config';
import { z } from 'zod';

const boolFromEnv = (defaultVal: boolean) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toLowerCase() === 'true' : v === undefined ? defaultVal : Boolean(v)),
    z.boolean()
  );

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DIRECT_URL: z.string().optional(),
  DATABASE_SSL_CA_PATH: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),
  SEED_DEFAULT_PASSWORD: z.string().optional(),
  ANALYTICS_SERVICE_URL: z.string().default('http://127.0.0.1:8000'),
  INTERNAL_SERVICE_TOKEN: z.string().default(''),
  FHIR_BASE_URL: z.string().default('http://127.0.0.1:8081/fhir'),
  FHIR_SERVICE_TOKEN: z.string().default(''),
  SMS_SANDBOX_URL: z.string().default('http://127.0.0.1:8082'),
  SMS_SANDBOX_TOKEN: z.string().default(''),
  SMTP_HOST: z.string().trim().default(process.env.DEFAULT_SMTP_HOST || '127.0.0.1'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_SECURE: boolFromEnv(false),
  SMTP_USER: z.string().trim().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM: z.string().trim().default('noreply@medicore.example'),
  SMTP_FROM_NAME: z.string().trim().default('MediCore Healthcare Simulation'),
  EMAIL_EXTERNAL_ENABLED: boolFromEnv(false),
  EMAIL_PROVIDER: z.enum(['smtp', 'resend', 'gmail_api']).default('smtp'),
  RESEND_API_KEY: z.string().trim().default(''),
  GMAIL_USER: z.string().trim().default(''),
  GMAIL_CLIENT_ID: z.string().trim().default(''),
  GMAIL_CLIENT_SECRET: z.string().trim().default(''),
  GMAIL_REFRESH_TOKEN: z.string().trim().default(''),
  INVITATION_TOKEN_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  WEBHOOK_SIGNING_SECRET: z.string().default(''),
  REDIS_URL: z.string().default('redis://127.0.0.1:6379')
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
