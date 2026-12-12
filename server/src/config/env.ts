import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const booleanFromEnv = z.union([z.boolean(), z.string()]).transform((val) => {
  if (typeof val === 'boolean') return val;
  return val.toLowerCase() === 'true';
});

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.enum(['development', 'test', 'staging', 'production']).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  MONGO_URI: z.string().min(1, 'MONGO_URI is required'),
  ALLOW_STANDALONE_MONGO_FALLBACK: booleanFromEnv.default(true),
  ENABLE_SWAGGER_DOCS: booleanFromEnv.optional(),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  COOKIE_SECRET: z.string().min(32, 'COOKIE_SECRET must be at least 32 characters'),
  KYC_ENCRYPTION_KEY: z.string().min(32, 'KYC_ENCRYPTION_KEY must be at least 32 characters'),
  SEED_ADMIN_EMAIL: z.string().email().optional().or(z.literal('')).default(''),
  SEED_ADMIN_PHONE: z.string().optional().default(''),
  SEED_ADMIN_PASSWORD: z.string().optional().default(''),

  // Development / Staging Demo Configuration (never enabled in genuine production; zero passwords in code)
  DEMO_MODE_ENABLED: booleanFromEnv.default(false),
  DEMO_ALLOWED_DB_NAMES: z
    .string()
    .default('tentkart_dev,tentkart_demo,tentkart_staging,tentkart_test,tentkart_e2e'),
  DEMO_CUSTOMER_PASSWORD: z.string().optional().default(''),
  DEMO_VENDOR_PASSWORD: z.string().optional().default(''),
  DEMO_ADMIN_PASSWORD: z.string().optional().default(''),

  PLATFORM_DEFAULT_TIMEZONE: z.string().default('Asia/Kolkata'),
  DEFAULT_COMMISSION_BPS: z.coerce.number().int().min(0).max(5000).default(1000),
  DEFAULT_ADVANCE_PERCENT: z.coerce.number().int().min(10).max(100).default(30),
  DEFAULT_GST_RATE_BPS: z.coerce.number().int().min(0).max(2800).default(1800),
  HOLD_DURATION_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  PENDING_PAYMENT_DEADLINE_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  DEFAULT_VENDOR_APPROVAL_SLA_HOURS: z.coerce.number().int().min(1).max(72).default(12),
  MAX_BOOKING_DURATION_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  MAX_ADVANCE_BOOKING_DAYS: z.coerce.number().int().min(7).max(730).default(365),
  ROAD_DETOUR_MULTIPLIER_BPS: z.coerce.number().int().min(10000).max(20000).default(12500),

  // Optional external integrations
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  GOOGLE_MAPS_SERVER_API_KEY: z.string().optional().default(''),
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),
});

export type AppEnv = z.infer<typeof envSchema>;
export type EffectiveDeploymentEnv = 'development' | 'test' | 'staging' | 'production';

export function getEffectiveDeploymentEnv(
  runtimeEnv: Pick<AppEnv, 'NODE_ENV' | 'APP_ENV'>,
): EffectiveDeploymentEnv {
  if (runtimeEnv.APP_ENV) {
    return runtimeEnv.APP_ENV;
  }
  return runtimeEnv.NODE_ENV;
}

export function extractMongoDatabaseName(mongoUri: string): string {
  try {
    const parsed = new URL(mongoUri);
    return parsed.pathname.replace(/^\/+/, '').split('/')[0]?.trim() || '';
  } catch {
    return '';
  }
}

export function isAllowedDemoDatabase(
  runtimeEnv: Pick<AppEnv, 'MONGO_URI' | 'DEMO_ALLOWED_DB_NAMES'>,
  mongoUriOverride?: string,
): boolean {
  const dbName = extractMongoDatabaseName(mongoUriOverride || runtimeEnv.MONGO_URI);
  if (!dbName || /prod|live/i.test(dbName)) {
    return false;
  }
  const allowed = runtimeEnv.DEMO_ALLOWED_DB_NAMES.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return allowed.includes(dbName);
}

export function isDemoModeAllowed(
  runtimeEnv: Pick<
    AppEnv,
    'NODE_ENV' | 'APP_ENV' | 'DEMO_MODE_ENABLED' | 'MONGO_URI' | 'DEMO_ALLOWED_DB_NAMES'
  >,
): boolean {
  const effectiveEnv = getEffectiveDeploymentEnv(runtimeEnv);
  if (effectiveEnv === 'production' || !runtimeEnv.DEMO_MODE_ENABLED) {
    return false;
  }
  if (runtimeEnv.NODE_ENV !== 'test') {
    return isAllowedDemoDatabase(runtimeEnv);
  }
  return true;
}

export function isSwaggerDocsEnabled(
  runtimeEnv: Pick<AppEnv, 'NODE_ENV' | 'APP_ENV' | 'ENABLE_SWAGGER_DOCS'>,
): boolean {
  const effectiveEnv = getEffectiveDeploymentEnv(runtimeEnv);
  if (effectiveEnv === 'production') {
    return false;
  }
  if (effectiveEnv === 'staging') {
    return runtimeEnv.ENABLE_SWAGGER_DOCS === true;
  }
  return runtimeEnv.ENABLE_SWAGGER_DOCS ?? true;
}

export function loadEnv(rawEnv: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Environment configuration validation failed: ${issues}`);
  }
  return parsed.data;
}

export const env: AppEnv = loadEnv();
