import 'server-only';
import { and, eq, gt, inArray, isNull, notExists, sql, type SQL } from 'drizzle-orm';
import { isRevealed } from '@/lib/event-rules';
import { readableCode } from '@/lib/ids';
import { PLANS } from '@/lib/plans';
import { SLUG_MAX } from '@/lib/slug';
import { getDb, schema } from '@/server/db';
import { isUniqueViolation } from '@/server/db/errors';
import type { EventRow } from '@/server/db/schema';
import { dropBookings } from '@/server/guest/uploads';
import { closeCheckouts } from '@/server/payments';
import { noteDropped, removeFiles } from '@/server/media/files';
import { settleReports, tellReporters } from '@/server/media/reports';
import type { EventInput } from './input';

const { events, guestSessions, mediaItems, payments, reports } = schema;

export type SaveResult = { ok: true; event: EventRow } | { ok: false; field: string; message: string };

export async function createEvent(hostId: string, input: EventInput): Promise<SaveResult> {
  const db = await getDb();
  try {
    const [event] = await db
      .insert(events)
      .values({ ...input, keepOriginals: false, hostId, joinCode: readableCode() })
      .returning();
    return { ok: true, event: event! };
  } catch (error) {
    if (isUniqueViolation(error, 'events_slug_idx')) return slugTaken(input);
    throw error;
  }
}

export async function updateEvent(event: EventRow, input: EventInput): Promise<SaveResult> {
  const db = await getDb();
  try {
    const [updated] = await db
      .update(events)
      .set({
        ...input,
        // A perk of the top pass; the form hides it for everyone else.
        keepOriginals: input.keepOriginals && PLANS[event.tier].keepOriginals,
        // A new time to develop is news again when it comes. One that has passed already is not.
        ...(input.revealAt?.getTime() !== event.revealAt?.getTime() && { readyToldAt: isRevealed(input) ? new Date() : null }),
        updatedAt: new Date(),
      })
      .where(eq(events.id, event.id))
      .returning();
    return { ok: true, event: updated! };
  } catch (error) {
    if (isUniqueViolation(error, 'events_slug_idx')) return slugTaken(input);
    throw error;
  }
}

async function slugTaken(input: EventInput): Promise<SaveResult> {
  const suggestion = await freeSlug(input.slug, input.eventDate.slice(0, 4));
  return { ok: false, field: 'slug', message: `That link is taken. "${suggestion}" is free.` };
}

async function freeSlug(base: string, year: string): Promise<string> {
  const db = await getDb();
  const stem = base.slice(0, SLUG_MAX - 8).replace(/-+$/, '');
  const candidates = [`${stem}-${year}`, ...[2, 3, 4, 5].map((n) => `${stem}-${n}`)];
  const taken = await db.select({ slug: events.slug }).from(events).where(inArray(events.slug, candidates));
  const used = new Set(taken.map((row) => row.slug));
  return candidates.find((slug) => !used.has(slug)) ?? `${stem}-${readableCode(5).toLowerCase()}`;
}

export async function setEventActive(eventId: string, isActive: boolean): Promise<void> {
  const db = await getDb();
  const now = new Date();
  await db
    .update(events)
    .set({ isActive, closedAt: isActive ? null : now, updatedAt: now })
    .where(eq(events.id, eventId));
}

const RETIRED_CODES_KEPT = 20;

/**
 * Replaces a guest code that got into the wrong hands. Guests whose photos have arrived stay in. Every other phone needs
 * the new code, and keeps what it has not sent until it has one.
 */
export async function changeGuestCode(event: Pick<EventRow, 'id' | 'joinCode' | 'retiredCodes'>): Promise<string> {
  const retired = [event.joinCode, ...event.retiredCodes].slice(0, RETIRED_CODES_KEPT);
  let joinCode = readableCode();
  while (retired.includes(joinCode)) joinCode = readableCode();

  const db = await getDb();
  // The code first: from here on nobody can join with the old one.
  await db.update(events).set({ joinCode, retiredCodes: retired, updatedAt: new Date() }).where(eq(events.id, event.id));

  // A phone that books in this very moment is still there afterwards. It goes the next time round.
  for (let round = 0; round < 5 && (await sendStrangersAway(event.id)); round++);
  return joinCode;
}

/** Forgets phones that have sent nothing. Returns whether there were any. */
async function sendStrangersAway(eventId: string): Promise<boolean> {
  const db = await getDb();
  const strangers = and(eq(guestSessions.eventId, eventId), eq(guestSessions.hasPlace, false), eq(guestSessions.isBlocked, false));
  const leaving = (await db.select({ id: guestSessions.id }).from(guestSessions).where(strangers)).map((guest) => guest.id);
  if (leaving.length === 0) return false;
  await dropBookings(eventId, leaving);
  await db.transaction(async (tx) => {
    // Locked first, so that a file booked or finished just now is seen, and its sender stays.
    await tx.select({ id: guestSessions.id }).from(guestSessions).where(inArray(guestSessions.id, leaving)).orderBy(guestSessions.id).for('update');
    const files = tx.select({ id: mediaItems.id }).from(mediaItems).where(eq(mediaItems.guestSessionId, guestSessions.id));
    await tx.delete(guestSessions).where(and(inArray(guestSessions.id, leaving), notExists(files)));
  });
  return true;
}

/** Clips, voice notes and the camera roll, as far as the pass goes. When the photos develop stays as it is. */
export async function allowClips(eventId: string): Promise<void> {
  const db = await getDb();
  await db.update(events).set({ mode: 'hybrid', updatedAt: new Date() }).where(eq(events.id, eventId));
}

/** Develops the photos right away. Only ever moves the reveal earlier. */
export async function revealNow(eventId: string): Promise<void> {
  const db = await getDb();
  const now = new Date();
  await db
    .update(events)
    .set({ revealAt: now, readyToldAt: now, updatedAt: now })
    .where(and(eq(events.id, eventId), gt(events.revealAt, now)));
}

/** Undoes a deletion that turned out not to be due. */
class NotDue extends Error {}

/**
 * Removes the event, every guest and every stored file. Payments stay in the books. With `onlyIf`, a condition on the
 * event as it is at the very last moment: if it does not hold any more, everything stays. Returns whether it is gone.
 */
export async function deleteEvent(event: EventRow, onlyIf?: SQL): Promise<boolean> {
  // Nobody should pay for an event that is gone. If Stripe does not answer, a late payment is still recorded and reported.
  await closeCheckouts(event.id).catch((error) => console.error('[events] could not close open checkouts', error));

  const db = await getDb();
  // Rows first: a failed file removal leaves orphans to clean up, never a gallery of broken photos.
  const removal = db.transaction(async (tx) => {
    const reported = await tx
      .select({ id: mediaItems.id })
      .from(mediaItems)
      .innerJoin(reports, and(eq(reports.mediaItemId, mediaItems.id), isNull(reports.resolvedAt)))
      .where(eq(mediaItems.eventId, event.id))
      .orderBy(mediaItems.id)
      .for('update', { of: mediaItems });
    const answers = await settleReports(tx, reported.map(({ id }) => id), 'removed');
    // In the same order as uploads (see media/room.ts), which may be arriving right now.
    const files = await tx.delete(mediaItems).where(eq(mediaItems.eventId, event.id)).returning();
    await tx.select({ id: guestSessions.id }).from(guestSessions).where(eq(guestSessions.eventId, event.id)).orderBy(guestSessions.id).for('update');
    const booked = await tx.delete(mediaItems).where(eq(mediaItems.eventId, event.id)).returning();
    // Whether a pass was used decides what its buyer gets back, also after this.
    await tx
      .update(payments)
      .set({ usedAt: sql`(select ${events.lastFileAt} from ${events} where ${events.id} = ${event.id} and ${events.lastFileAt} > ${payments.paidAt})` })
      .where(eq(payments.eventId, event.id));
    const gone = await tx.delete(events).where(and(eq(events.id, event.id), onlyIf)).returning({ id: events.id });
    if (onlyIf && gone.length === 0) throw new NotDue();
    return { keys: await noteDropped(tx, [...files, ...booked], [event.coverKey]), answers };
  });
  const removed = await removal.catch((error: unknown) => {
    if (error instanceof NotDue) return null;
    throw error;
  });
  if (!removed) return false;
  await removeFiles(removed.keys);
  await tellReporters(removed.answers);
  return true;
}
