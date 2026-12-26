import 'server-only';
import path from 'node:path';
import { z } from 'zod';

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

const flag = z
  .string()
  .optional()
  .transform((value) => value === 'true' || value === '1');

const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  APP_URL: optionalString,
  AUTH_SECRET: optionalString,
  ALLOW_LOCAL_SERVICES: flag,
  DATA_DIR: optionalString,

  DATABASE_URL: optionalString,
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),

  STORAGE_DRIVER: z.enum(['s3', 'local']).optional(),
  S3_BUCKET: optionalString,
  S3_REGION: z.string().default('auto'),
  S3_ENDPOINT: optionalString,
  S3_ACCESS_KEY_ID: optionalString,
  S3_SECRET_ACCESS_KEY: optionalString,
  S3_FORCE_PATH_STYLE: flag,

  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,

  EMAIL_FROM: optionalString,
  RESEND_API_KEY: optionalString,
  SMTP_URL: optionalString,

  STRIPE_SECRET_KEY: optionalString,
  STRIPE_WEBHOOK_SECRET: optionalString,
  STRIPE_PROMOTION_CODES: flag,
  TAX_NOTE: optionalString,

  CRON_SECRET: optionalString,
});

export interface AppConfig {
  isProduction: boolean;
  /** True in development, or when a production build is run locally with ALLOW_LOCAL_SERVICES=true. */
  localServices: boolean;
  appUrl: string | null;
  authSecret: string;
  dataDir: string;
  database: { kind: 'postgres'; url: string; poolMax: number } | { kind: 'embedded'; dir: string };
  storage:
    | {
        kind: 's3';
        bucket: string;
        region: string;
        endpoint?: string;
        accessKeyId?: string;
        secretAccessKey?: string;
        forcePathStyle: boolean;
      }
    | { kind: 'local'; dir: string };
  email: { kind: 'resend'; apiKey: string; from: string } | { kind: 'smtp'; url: string; from: string } | { kind: 'console' };
  google: { clientId: string; clientSecret: string } | null;
  stripe: { secretKey: string; webhookSecret: string | null; promotionCodes: boolean } | null;
  /** What to say about VAT next to a price. Comes from the accountant; until then nothing is claimed. */
  taxNote: string | null;
  cronSecret: string | null;
}

const DEV_SECRET = 'development-only-secret-do-not-use-in-production';

export function loadConfig(source: Record<string, string | undefined>): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`).join('\n');
    throw new Error(`Invalid environment variables:\n${details}`);
  }

  const env = parsed.data;
  const isProduction = env.NODE_ENV === 'production';
  const localServices = !isProduction || env.ALLOW_LOCAL_SERVICES;
  const problems: string[] = [];
  const dataDir = path.resolve(/* turbopackIgnore: true */ process.cwd(), env.DATA_DIR ?? '.data');

  const appUrl = env.APP_URL?.replace(/\/+$/, '') ?? null;
  if (appUrl && !/^https?:\/\//.test(appUrl)) problems.push('APP_URL must start with http:// or https://');

  if (!localServices) {
    if (!appUrl) problems.push('APP_URL is required. QR codes and sign-in emails point to it.');
    if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32) {
      problems.push('AUTH_SECRET is required and must be at least 32 characters (openssl rand -base64 32).');
    }
    if (!env.DATABASE_URL) problems.push('DATABASE_URL is required.');
    if (!env.S3_BUCKET && env.STORAGE_DRIVER !== 'local') {
      problems.push('Set S3_BUCKET, or STORAGE_DRIVER=local if this server has a persistent disk.');
    }
    if (!env.RESEND_API_KEY && !env.SMTP_URL) {
      problems.push('Set RESEND_API_KEY or SMTP_URL so hosts can receive sign-in links.');
    }
    if (!env.EMAIL_FROM) problems.push('EMAIL_FROM is required, for example "VowCam <hello@yourdomain.com>".');
  }

  const storageKind = env.STORAGE_DRIVER ?? (env.S3_BUCKET ? 's3' : 'local');
  if (storageKind === 's3' && !env.S3_BUCKET) problems.push('S3_BUCKET is required when STORAGE_DRIVER=s3.');

  if (problems.length > 0) {
    throw new Error(`Configuration problems:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  }

  const from = env.EMAIL_FROM ?? 'VowCam <dev@localhost>';

  return {
    isProduction,
    localServices,
    appUrl,
    authSecret: env.AUTH_SECRET ?? DEV_SECRET,
    dataDir,
    database: env.DATABASE_URL
      ? { kind: 'postgres', url: env.DATABASE_URL, poolMax: env.DATABASE_POOL_MAX }
      : { kind: 'embedded', dir: path.join(dataDir, 'postgres') },
    storage:
      storageKind === 's3'
        ? {
            kind: 's3',
            bucket: env.S3_BUCKET!,
            region: env.S3_REGION,
            endpoint: env.S3_ENDPOINT,
            accessKeyId: env.S3_ACCESS_KEY_ID,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            forcePathStyle: env.S3_FORCE_PATH_STYLE,
          }
        : { kind: 'local', dir: path.join(dataDir, 'storage') },
    email: env.RESEND_API_KEY
      ? { kind: 'resend', apiKey: env.RESEND_API_KEY, from }
      : env.SMTP_URL
        ? { kind: 'smtp', url: env.SMTP_URL, from }
        : { kind: 'console' },
    google:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
        : null,
    stripe: env.STRIPE_SECRET_KEY
      ? { secretKey: env.STRIPE_SECRET_KEY, webhookSecret: env.STRIPE_WEBHOOK_SECRET ?? null, promotionCodes: env.STRIPE_PROMOTION_CODES }
      : null,
    taxNote: env.TAX_NOTE ?? null,
    cronSecret: env.CRON_SECRET ?? null,
  };
}

let cached: AppConfig | undefined;

/** Read lazily so that `next build` never needs runtime secrets. */
export function config(): AppConfig {
  cached ??= loadConfig(process.env);
  return cached;
}

/** Tests change the environment and start over. */
export function resetConfig(): void {
  cached = undefined;
}
