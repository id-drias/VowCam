import 'server-only';
import { lt } from 'drizzle-orm';
import { getDb, schema } from '@/server/db';
import { dropAbandonedUploads } from '@/server/guest/uploads';
import { removeDroppedFiles } from '@/server/media/files';
import { sendWaiting } from '@/server/email/outbox';
import { tellAllDeveloped } from '@/server/events/notices';
import { letGoOfOldEvents } from '@/server/events/retention';
import { dropOldReports } from '@/server/media/reports';
import { finishOrders } from '@/server/payments/orders';
import { clearExpiredRateLimits } from '@/server/rate-limit';

const { sessions, verifications } = schema;

/** Enough for a day, small enough to finish before a serverless time limit. The next run takes the rest. */
const UPLOADS_PER_RUN = 500;

/** Daily tidying. Safe to run at any time and as often as you like. */
export async function cleanUp(now = new Date()): Promise<{ abandonedUploads: number; oldEvents: number }> {
  const db = await getDb();
  let [abandonedUploads, oldEvents] = [0, 0];
  // Buyers' money comes first, and one thing that fails does not hold up the rest.
  const steps: (() => Promise<unknown>)[] = [
    () => finishOrders(now),
    () => tellHosts(now),
    async () => (oldEvents = await letGoOfOldEvents(now)),
    () => dropOldReports(now),
    () => clearExpiredRateLimits(),
    () => db.delete(sessions).where(lt(sessions.expiresAt, now)),
    () => db.delete(verifications).where(lt(verifications.expiresAt, now)),
    async () => (abandonedUploads = await dropAbandonedUploads(now, UPLOADS_PER_RUN)),
    () => removeDroppedFiles(now),
  ];
  const failures: unknown[] = [];
  for (const step of steps) await step().catch((error: unknown) => failures.push(error));
  if (failures.length > 0) throw new AggregateError(failures, 'Part of the clean-up failed. The next run tries again.');
  return { abandonedUploads, oldEvents };
}

/** Emails that are due or did not go out the first time. Worth doing more often than the rest. */
export async function tellHosts(now = new Date()): Promise<void> {
  await tellAllDeveloped(now);
  await sendWaiting(now);
}
