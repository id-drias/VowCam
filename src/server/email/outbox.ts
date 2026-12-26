import 'server-only';
import { and, asc, eq, isNotNull, isNull, lt, not, or, sql } from 'drizzle-orm';
import { getDb, schema, type Executor } from '@/server/db';
import { sendEmail, type EmailMessage } from './index';

const { outbox } = schema;

/*
 * Emails that must go out once, and go out later when the mail server is down. What to say is worked out when the email
 * is written down. Orders have their own bookkeeping, in payments/orders.ts, because the law asks for proof of those.
 */

const DAY_MS = 24 * 60 * 60_000;
/** Longer than any email takes. After that, whoever was sending it is taken for dead. */
const CLAIM_MS = 5 * 60_000;
/** Old news helps nobody. A warning that photos will go is the exception: nothing goes before it was sent. */
const TRY_FOR_MS = 7 * DAY_MS;
const WARNING = 'expiring:';
const PER_RUN = 200;

/** Writes an email down. The same key is only ever written down once. */
export async function noteEmail(db: Executor, key: string, message: EmailMessage, eventId: string | null = null): Promise<boolean> {
  const added = await db.insert(outbox).values({ key, message, eventId }).onConflictDoNothing().returning({ key: outbox.key });
  return added.length > 0;
}

/** Writes it down and sends it. Never throws: what fails here is sent by the clean-up. */
export async function queueEmail(key: string, message: EmailMessage, eventId: string | null = null): Promise<void> {
  try {
    if (await noteEmail(await getDb(), key, message, eventId)) await sendNoted(key);
  } catch (error) {
    console.error(`[email] ${key} could not be written down`, error);
  }
}

export async function sendNoted(key: string): Promise<void> {
  const db = await getDb();
  const now = new Date();
  const [claimed] = await db
    .update(outbox)
    .set({ claimedAt: now })
    .where(and(eq(outbox.key, key), isNull(outbox.sentAt), or(isNull(outbox.claimedAt), lt(outbox.claimedAt, new Date(now.getTime() - CLAIM_MS)))))
    .returning();
  if (!claimed?.message) return;
  try {
    await sendEmail(claimed.message);
    // That it was sent is worth remembering. What was in it, and to whom, is not.
    await db.update(outbox).set({ sentAt: new Date(), claimedAt: null, message: null }).where(eq(outbox.key, key));
  } catch (error) {
    console.error(`[email] ${key} did not go out. The clean-up tries again.`, error);
    await db.update(outbox).set({ claimedAt: null }).where(eq(outbox.key, key));
  }
}

/** So that the same email can be sent again when there is a new reason for it. */
export async function forgetEmail(db: Executor, key: string): Promise<void> {
  await db.delete(outbox).where(eq(outbox.key, key));
}

/** Everything that is still waiting, the oldest first. */
export async function sendWaiting(now: Date): Promise<void> {
  const db = await getDb();
  const isWarning = sql`starts_with(${outbox.key}, ${WARNING})`;
  await db.delete(outbox).where(and(isNull(outbox.sentAt), not(isWarning), lt(outbox.createdAt, new Date(now.getTime() - TRY_FOR_MS))));
  // Emails about an event are remembered as long as the event is.
  await db.delete(outbox).where(and(isNotNull(outbox.sentAt), isNull(outbox.eventId), lt(outbox.sentAt, new Date(now.getTime() - 30 * DAY_MS))));
  const waiting = await db.select({ key: outbox.key }).from(outbox).where(isNull(outbox.sentAt)).orderBy(asc(outbox.createdAt)).limit(PER_RUN);
  for (const { key } of waiting) await sendNoted(key);
}

export const warningKey = (eventId: string) => `${WARNING}${eventId}`;
