import 'server-only';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { getDb, schema } from '@/server/db';
import { decreaseMediaCount } from '@/server/events/mutations';
import { getStorage } from '@/server/storage';

const { events, guestSessions, mediaItems } = schema;

export interface MediaFlags {
  isApproved?: boolean;
  isHidden?: boolean;
  isFeatured?: boolean;
}

/** Changes many items at once. The event id in the filter keeps hosts inside their own albums. */
export async function flagMedia(eventId: string, ids: string[], flags: MediaFlags): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  const showsNow = flags.isApproved === true || flags.isHidden === false;
  await db
    .update(mediaItems)
    // The live screen asks for "what became visible since"; approving or unhiding counts as new.
    .set({ ...flags, ...(showsNow ? { readyAt: new Date() } : {}) })
    .where(and(eq(mediaItems.eventId, eventId), inArray(mediaItems.id, ids), isNotNull(mediaItems.readyAt)));
}

/** Deletes for good: rows, originals, thumbnails and clean copies. */
export async function deleteMedia(eventId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  const removed = await db.transaction(async (tx) => {
    const rows = await tx
      .delete(mediaItems)
      .where(and(eq(mediaItems.eventId, eventId), inArray(mediaItems.id, ids)))
      .returning({ original: mediaItems.storageKey, thumbnail: mediaItems.thumbnailKey, clean: mediaItems.cleanKey });
    if (rows.length > 0) {
      await tx
        .update(events)
        .set({ mediaCount: decreaseMediaCount(rows.length) })
        .where(eq(events.id, eventId));
    }
    return rows;
  });
  const keys = removed.flatMap((row) => [row.original, row.thumbnail, row.clean]).filter((key): key is string => key !== null);
  await getStorage().remove(keys);
}

/** Stops a phone from adding anything and takes its pictures out of sight. Undoing it brings them back as they were. */
export async function setGuestBlocked(eventId: string, guestId: string, isBlocked: boolean): Promise<void> {
  const db = await getDb();
  await db
    .update(guestSessions)
    .set({ isBlocked })
    .where(and(eq(guestSessions.id, guestId), eq(guestSessions.eventId, eventId)));
}
