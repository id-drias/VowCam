import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, eq, isNull, lt, or } from 'drizzle-orm';
import { PLANS } from '@/lib/plans';
import { getDb, schema } from '@/server/db';
import type { EventRow, GuestSessionRow } from '@/server/db/schema';
import type { GuestErrorCode } from '@/server/http/responses';
import { tookItInTime } from './late';
import { issueGuestToken } from './token';

const { guestSessions } = schema;

export type JoinResult = { ok: true; guest: GuestSessionRow; token: string } | { ok: false; code: GuestErrorCode };

/**
 * Adds a phone to the event. A closed event only takes phones that were offline and still hold a photo from before:
 * `firstPhotoAt` says when, and every photo is checked again as it is sent.
 * Joining takes no place: anyone with the code could use them all up. The first file that arrives does (see media/room.ts).
 * Once every place is taken, new phones hear so here, before they start shooting.
 */
export async function joinEvent(event: EventRow, displayName: string | null, firstPhotoAt: Date | null = null): Promise<JoinResult> {
  const isLate = firstPhotoAt !== null && tookItInTime(event, firstPhotoAt);
  if (!event.isActive && !isLate) return { ok: false, code: 'paused' };
  const { maxGuests } = PLANS[event.tier];
  if (maxGuests !== null && event.guestCount >= maxGuests) return { ok: false, code: 'event_full' };

  const id = randomUUID();
  const { token, tokenHash } = issueGuestToken(id);
  const db = await getDb();
  const [guest] = await db.insert(guestSessions).values({ id, eventId: event.id, tokenHash, displayName }).returning();
  return { ok: true, guest: guest!, token };
}

export async function renameGuest(guestId: string, displayName: string | null): Promise<GuestSessionRow> {
  const db = await getDb();
  const [guest] = await db
    .update(guestSessions)
    .set({ displayName, lastSeenAt: new Date() })
    .where(eq(guestSessions.id, guestId))
    .returning();
  return guest!;
}

/** Keeps "last seen" useful without a write on every request. */
export async function touchGuest(guestId: string): Promise<void> {
  const db = await getDb();
  const stale = new Date(Date.now() - 5 * 60_000);
  await db
    .update(guestSessions)
    .set({ lastSeenAt: new Date() })
    .where(and(eq(guestSessions.id, guestId), or(isNull(guestSessions.lastSeenAt), lt(guestSessions.lastSeenAt, stale))));
}
