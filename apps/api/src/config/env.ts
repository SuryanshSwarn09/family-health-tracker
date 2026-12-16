import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../../../..');

dotenv.config({ path: path.join(rootDir, '.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const boolFromEnv = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_URL: z.string().url().default('http://localhost:5173'),
  API_URL: z.string().url().default('http://localhost:4000'),
  COOKIE_SECURE: boolFromEnv.default('false'),

  DATABASE_PROVIDER: z.enum(['sqlite', 'postgresql']).default('sqlite'),
  DATABASE_URL: z.string().min(1).default('file:./dev.db'),

  SESSION_SECRET: z.string().min(16, 'SESSION_SECRET must be at least 16 characters'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(24 * 90).default(168),
  REPORT_ENCRYPTION_KEY: z.string().min(16).optional(),

  ALLOW_PUBLIC_SIGNUP: boolFromEnv.default('false'),
  MAX_FAMILY_MEMBERS: z.coerce.number().int().min(1).max(20).default(4),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

  WEBAUTHN_RP_ID: z.string().min(1).default('localhost'),
  WEBAUTHN_RP_NAME: z.string().min(1).default('Family Health Tracker'),
  WEBAUTHN_ORIGIN: z.string().min(1).default('http://localhost:5173'),

  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: boolFromEnv.default('false'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().default('Family Health Tracker <noreply@example.local>'),
  EMAIL_DEV_OUTBOX: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : v === 'true' || v === '1')),
  DEV_OUTBOX_DIR: z.string().default(path.join(rootDir, 'dev-outbox')),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default(path.join(rootDir, 'storage')),
  S3_BUCKET: z.string().optional().default(''),
  S3_REGION: z.string().default('us-east-1'),
  S3_ENDPOINT: z.string().optional().default(''),
  S3_ACCESS_KEY_ID: z.string().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(''),
  S3_FORCE_PATH_STYLE: boolFromEnv.default('false'),

  DEFAULT_TIMEZONE: z.string().default('Asia/Kolkata'),
  DEFAULT_GRACE_MINUTES: z.coerce.number().int().min(0).max(360).default(60),
  DEFAULT_CORRECTION_WINDOW_DAYS: z.coerce.number().int().min(1).max(60).default(7),
  DEFAULT_REORDER_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  DEFAULT_CRITICAL_STOCK_DAYS: z.coerce.number().int().min(0).max(30).default(2),
  DEFAULT_EXPIRY_WARNING_DAYS: z.coerce.number().int().min(1).max(180).default(30),
});

export type EnvConfig = z.infer<typeof envSchema> & {
  webAuthnOrigins: string[];
};

let cachedEnv: EnvConfig | null = null;

export function getEnv(): EnvConfig {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.parse(process.env);
  if (parsed.NODE_ENV === 'production' && !parsed.COOKIE_SECURE) {
    throw new Error('COOKIE_SECURE must be true in production');
  }
  cachedEnv = {
    ...parsed,
    webAuthnOrigins: parsed.WEBAUTHN_ORIGIN.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  };
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}

export const SESSION_COOKIE_NAME = 'fht_session';
export const CSRF_COOKIE_NAME = 'fht_csrf';
