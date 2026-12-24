import 'server-only';
import { lt } from 'drizzle-orm';
import { getDb, schema } from '@/server/db';
import { dropAbandonedUploads } from '@/server/guest/uploads';
import { clearExpiredRateLimits } from '@/server/rate-limit';

const { sessions, verifications } = schema;

/** Enough for a day, small enough to finish before a serverless time limit. The next run takes the rest. */
const UPLOADS_PER_RUN = 500;

/** Daily tidying. Safe to run at any time and as often as you like. */
export async function cleanUp(now = new Date()): Promise<{ abandonedUploads: number }> {
  const db = await getDb();
  await clearExpiredRateLimits();
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  await db.delete(verifications).where(lt(verifications.expiresAt, now));
  return { abandonedUploads: await dropAbandonedUploads(now, UPLOADS_PER_RUN) };
}
