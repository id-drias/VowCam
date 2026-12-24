import 'server-only';
import { createHmac } from 'node:crypto';
import { eq, lt, sql } from 'drizzle-orm';
import { getDb, schema } from '@/server/db';
import { config } from '@/server/env';

const { rateLimits } = schema;

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/** `what` often contains an IP address or an email, so only a keyed hash of it is stored. */
const counterFor = (what: string) => createHmac('sha256', config().authSecret).update(what).digest('base64url');

const secondsUntil = (until: Date, now: Date) => Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 1000));

/**
 * Fixed-window counter kept in Postgres, so the limit holds across serverless
 * instances without another service to run.
 */
export async function rateLimit(what: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
  const db = await getDb();
  const key = counterFor(what);
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowSeconds * 1000);

  const [row] = await db
    .insert(rateLimits)
    .values({ key, hits: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        hits: sql`case when ${rateLimits.resetAt} <= ${now.toISOString()}::timestamptz then 1 else ${rateLimits.hits} + 1 end`,
        resetAt: sql`case when ${rateLimits.resetAt} <= ${now.toISOString()}::timestamptz then ${resetAt.toISOString()}::timestamptz else ${rateLimits.resetAt} end`,
      },
    })
    .returning();

  const hits = row?.hits ?? 1;
  const until = row?.resetAt ?? resetAt;
  return {
    allowed: hits <= limit,
    retryAfterSeconds: secondsUntil(until, now),
  };
}

/** Looks at a counter without adding to it. */
export async function checkLimit(what: string, limit: number): Promise<RateLimitResult> {
  const db = await getDb();
  const now = new Date();
  const [row] = await db.select().from(rateLimits).where(eq(rateLimits.key, counterFor(what))).limit(1);
  if (!row || row.resetAt <= now) return { allowed: true, retryAfterSeconds: 0 };
  return { allowed: row.hits <= limit, retryAfterSeconds: secondsUntil(row.resetAt, now) };
}

export async function clearExpiredRateLimits(): Promise<void> {
  const db = await getDb();
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, new Date()));
}
