import 'server-only';
import { and, count, countDistinct, eq, gt, inArray, ne, not, notExists, or, sql } from 'drizzle-orm';
import { PLANS } from '@/lib/plans';
import { schema, type Transaction } from '@/server/db';
import type { EventRow, GuestSessionRow, MediaItemRow } from '@/server/db/schema';

const { events, guestSessions, mediaItems } = schema;

/*
 * What an event has room for: files, storage and guests.
 *
 * Storage and guests are counted when a file has really arrived. A booking holds room for an hour, so somebody who joins
 * again and again, or books files and never sends them, cannot fill an event for long. A guest is a phone that sent
 * something which is still there, and is not blocked.
 *
 * Everything that changes these totals locks files first, then guests by id, then the event, so two requests never wait
 * for each other.
 */

/** A file on its way holds its place this long. A slower one is still welcome: whatever arrives is kept. */
export const BOOKING_HOLDS_MS = 60 * 60_000;

export type NoRoom = 'roll_full' | 'storage_full' | 'guest_full' | 'event_full';

const holdsRoom = () => gt(mediaItems.createdAt, new Date(Date.now() - BOOKING_HOLDS_MS));
export const isStale = (item: Pick<MediaItemRow, 'createdAt'>): boolean => Date.now() - item.createdAt.getTime() >= BOOKING_HOLDS_MS;

/** Makes sure there is room for one more file. Returns why not. The caller has already locked the guest. */
export async function takeRoom(
  tx: Transaction,
  event: Pick<EventRow, 'id' | 'tier'>,
  guest: Pick<GuestSessionRow, 'id' | 'hasPlace'>,
  bytes: number,
): Promise<NoRoom | null> {
  const { maxMedia, maxGuests, maxStorageBytes, maxGuestBytes } = PLANS[event.tier];
  // From here on, bookings for this event go one at a time.
  const [counts] = await tx
    .update(events)
    .set({ mediaCount: sql`${events.mediaCount} + 1` })
    .where(eq(events.id, event.id))
    .returning({ mediaCount: events.mediaCount, storageBytes: events.storageBytes, guestCount: events.guestCount });
  // The event was deleted a moment ago.
  if (!counts) return 'roll_full';

  const onItsWay = and(eq(mediaItems.status, 'pending'), holdsRoom());
  if (maxMedia !== null && counts.mediaCount > maxMedia) {
    const [lapsed] = await tx
      .select({ files: count() })
      .from(mediaItems)
      .where(and(eq(mediaItems.eventId, event.id), eq(mediaItems.status, 'pending'), not(holdsRoom())));
    if (counts.mediaCount - lapsed!.files > maxMedia) return 'roll_full';
  }
  const [[mine], [coming], [newcomers]] = [
    await tx
      .select({ bytes: total() })
      .from(mediaItems)
      .where(and(eq(mediaItems.guestSessionId, guest.id), or(eq(mediaItems.status, 'ready'), onItsWay))),
    await tx.select({ bytes: total() }).from(mediaItems).where(and(eq(mediaItems.eventId, event.id), onItsWay)),
    await tx
      .select({ guests: countDistinct(mediaItems.guestSessionId) })
      .from(mediaItems)
      .innerJoin(guestSessions, eq(guestSessions.id, mediaItems.guestSessionId))
      .where(
        and(
          eq(mediaItems.eventId, event.id),
          onItsWay,
          eq(guestSessions.hasPlace, false),
          eq(guestSessions.isBlocked, false),
          ne(guestSessions.id, guest.id),
        ),
      ),
  ];
  if (maxGuests !== null && !guest.hasPlace && counts.guestCount + newcomers!.guests >= maxGuests) return 'event_full';
  if (counts.storageBytes + coming!.bytes + bytes > maxStorageBytes) return 'storage_full';
  if (mine!.bytes + bytes > maxGuestBytes) return 'guest_full';
  return null;
}

const total = () => sql<number>`coalesce(sum(${mediaItems.storedBytes}), 0)`.mapWith(Number);

/**
 * A file has arrived: it takes up storage, and the first one makes its sender a guest. Returns why it cannot stay, if its
 * booking had lapsed and the storage has gone to others since. The caller has marked it as ready, and undoes that then.
 */
export async function countArrival(tx: Transaction, event: Pick<EventRow, 'tier'>, item: MediaItemRow): Promise<NoRoom | null> {
  await tx.select({ id: guestSessions.id }).from(guestSessions).where(eq(guestSessions.id, item.guestSessionId)).for('update');
  const placed = await tx
    .update(guestSessions)
    .set({ hasPlace: true })
    .where(and(eq(guestSessions.id, item.guestSessionId), eq(guestSessions.hasPlace, false), eq(guestSessions.isBlocked, false)))
    .returning({ id: guestSessions.id });
  const [counts] = await tx
    .update(events)
    .set({ storageBytes: sql`${events.storageBytes} + ${item.storedBytes}`, guestCount: sql`${events.guestCount} + ${placed.length}`, lastFileAt: new Date() })
    .where(eq(events.id, item.eventId))
    .returning({ storageBytes: events.storageBytes });
  if (!counts || !isStale(item)) return null;

  const { maxStorageBytes, maxGuestBytes } = PLANS[event.tier];
  if (counts.storageBytes > maxStorageBytes) return 'storage_full';
  const [mine] = await tx
    .select({ bytes: total() })
    .from(mediaItems)
    .where(and(eq(mediaItems.guestSessionId, item.guestSessionId), or(eq(mediaItems.status, 'ready'), holdsRoom())));
  return mine!.bytes > maxGuestBytes ? 'guest_full' : null;
}

type Removed = Pick<MediaItemRow, 'guestSessionId' | 'storedBytes' | 'status'>;

/** Call after deleting files, in the same transaction. A guest with nothing left gives their place back. */
export async function giveBackRoom(tx: Transaction, eventId: string, removed: Removed[]): Promise<void> {
  if (removed.length === 0) return;
  const guestIds = [...new Set(removed.map((item) => item.guestSessionId))];
  await tx.select({ id: guestSessions.id }).from(guestSessions).where(inArray(guestSessions.id, guestIds)).orderBy(guestSessions.id).for('update');
  const left = await tx
    .update(guestSessions)
    .set({ hasPlace: false })
    .where(and(inArray(guestSessions.id, guestIds), eq(guestSessions.hasPlace, true), notExists(arrived(tx))))
    .returning({ id: guestSessions.id });
  const bytes = removed.reduce((sum, item) => sum + (item.status === 'ready' ? item.storedBytes : 0), 0);
  await tx
    .update(events)
    .set({
      mediaCount: sql`greatest(0, ${events.mediaCount} - ${removed.length})`,
      storageBytes: sql`greatest(0, ${events.storageBytes} - ${bytes})`,
      guestCount: sql`greatest(0, ${events.guestCount} - ${left.length})`,
    })
    .where(eq(events.id, eventId));
}

/** Files of the guest in the surrounding query that made it. */
const arrived = (tx: Transaction) =>
  tx
    .select({ one: sql`1` })
    .from(mediaItems)
    .where(and(eq(mediaItems.guestSessionId, guestSessions.id), eq(mediaItems.status, 'ready')));

/** Blocking frees the guest's place. Unblocking takes one again, even in a full event: the host asked for it. */
export async function switchBlock(tx: Transaction, eventId: string, guestId: string, isBlocked: boolean): Promise<void> {
  const [guest] = await tx
    .select({ hasPlace: guestSessions.hasPlace })
    .from(guestSessions)
    .where(and(eq(guestSessions.id, guestId), eq(guestSessions.eventId, eventId)))
    .for('update');
  if (!guest) return;
  const [file] = await tx
    .select({ id: mediaItems.id })
    .from(mediaItems)
    .where(and(eq(mediaItems.guestSessionId, guestId), eq(mediaItems.status, 'ready')))
    .limit(1);
  const hasPlace = !isBlocked && file !== undefined;
  await tx.update(guestSessions).set({ isBlocked, hasPlace }).where(eq(guestSessions.id, guestId));
  const change = Number(hasPlace) - Number(guest.hasPlace);
  if (change === 0) return;
  await tx
    .update(events)
    .set({ guestCount: sql`greatest(0, ${events.guestCount} + ${change})` })
    .where(eq(events.id, eventId));
}
