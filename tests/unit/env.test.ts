import { describe, expect, it } from 'vitest';
import { loadConfig } from '@/server/env';

const production = {
  NODE_ENV: 'production',
  APP_URL: 'https://example.com/',
  AUTH_SECRET: 'x'.repeat(32),
  DATABASE_URL: 'postgres://localhost/app',
  S3_BUCKET: 'photos',
  RESEND_API_KEY: 're_123',
  EMAIL_FROM: 'App <hi@example.com>',
};

describe('loadConfig', () => {
  it('needs nothing in development', () => {
    const config = loadConfig({});
    expect(config.database.kind).toBe('embedded');
    expect(config.storage.kind).toBe('local');
    expect(config.email.kind).toBe('console');
    expect(config.localServices).toBe(true);
  });

  it('accepts a complete production setup and trims the trailing slash', () => {
    const config = loadConfig(production);
    expect(config.appUrl).toBe('https://example.com');
    expect(config.database.kind).toBe('postgres');
    expect(config.storage.kind).toBe('s3');
    expect(config.localServices).toBe(false);
  });

  it('lists every missing production setting at once', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrowError(
      /APP_URL[\s\S]*AUTH_SECRET[\s\S]*DATABASE_URL[\s\S]*S3_BUCKET[\s\S]*RESEND_API_KEY[\s\S]*EMAIL_FROM/,
    );
  });

  it('only allows local services in production when asked to', () => {
    const config = loadConfig({ NODE_ENV: 'production', ALLOW_LOCAL_SERVICES: 'true' });
    expect(config.localServices).toBe(true);
    expect(config.database.kind).toBe('embedded');
  });

  it('allows disk storage on a server with a persistent volume', () => {
    const config = loadConfig({ ...production, S3_BUCKET: undefined, STORAGE_DRIVER: 'local' });
    expect(config.storage.kind).toBe('local');
  });
});
