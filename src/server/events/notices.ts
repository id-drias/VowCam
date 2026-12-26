import 'server-only';
import { and, eq, gt, isNull, lte } from 'drizzle-orm';
import { isRevealed } from '@/lib/event-rules';
import { getDb, schema } from '@/server/db';
import type { EventRow, UserRow } from '@/server/db/schema';
import { createdEmail, developedEmail, fullEmail, isEventFull, type EventFull } from '@/server/email/events';
import { noteEmail, queueEmail, sendNoted } from '@/server/email/outbox';
import type { GuestErrorCode } from '@/server/http/responses';
import { getEventStats } from './queries';

const { events, users } = schema;

/** What hosts hear from us by email while their event runs. None of these ever stops what caused it. */
const quietly = (what: string, task: () => Promise<void>): Promise<void> => task().catch((error: unknown) => console.error(`[events] ${what}`, error));

async function hostOf(event: Pick<EventRow, 'hostId'>): Promise<UserRow | null> {
  const db = await getDb();
  const [host] = await db.select().from(users).where(eq(users.id, event.hostId)).limit(1);
  return host ?? null;
}

export const tellCreated = (event: EventRow) =>
  quietly('could not tell the host about a new event', async () => {
    const host = await hostOf(event);
    if (host) await queueEmail(`created:${event.id}`, createdEmail(host, event), event.id);
  });

/** A guest was turned away because the event is full. Once per limit and pass: a bigger pass starts over. */
export const tellFull = (event: EventRow, code: GuestErrorCode | EventFull) =>
  quietly('could not tell the host that an event is full', async () => {
    if (!isEventFull(code)) return;
    const host = await hostOf(event);
    if (host) await queueEmail(`full:${code}:${event.tier}:${event.id}`, fullEmail(host, event, code), event.id);
  });

/** Cheap to ask: only what the event itself says. */
export const isFilmNews = (event: EventRow, now = new Date()): boolean => event.revealAt !== null && event.readyToldAt === null && event.mediaCount > 0 && isRevealed(event, now);

/**
 * The photos have developed. Called whenever a guest looks, so the email goes out within moments, and by the clean-up
 * for events nobody looked at. `readyToldAt` keeps it to one, and to one lookup.
 */
export const tellDeveloped = (event: EventRow, now = new Date()) =>
  quietly('could not tell the host that the photos have developed', async () => {
    if (!event.revealAt || !isFilmNews(event, now)) return;
    const [host, stats] = await Promise.all([hostOf(event), getEventStats(event.id)]);
    const arrived = stats.photos + stats.videos + stats.audio;
    if (!host || arrived === 0) return;
    const key = `developed:${event.id}:${event.revealAt.getTime()}`;
    const db = await getDb();
    const isFirst = await db.transaction(async (tx) => {
      const [mine] = await tx
        .update(events)
        .set({ readyToldAt: now })
        .where(and(eq(events.id, event.id), isNull(events.readyToldAt), lte(events.revealAt, now)))
        .returning({ id: events.id });
      return mine ? noteEmail(tx, key, developedEmail(host, event, arrived, stats.pendingReview), event.id) : false;
    });
    if (isFirst) await sendNoted(key);
  });

const STILL_NEWS_MS = 7 * 24 * 60 * 60_000;

export async function tellAllDeveloped(now: Date): Promise<void> {
  const db = await getDb();
  const due = await db
    .select()
    .from(events)
    .where(and(lte(events.revealAt, now), gt(events.revealAt, new Date(now.getTime() - STILL_NEWS_MS)), isNull(events.readyToldAt), gt(events.mediaCount, 0)));
  for (const event of due) await tellDeveloped(event, now);
}
