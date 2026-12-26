import 'server-only';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { getDb, schema } from '@/server/db';
import { dropBookings } from '@/server/guest/uploads';
import { noteDropped, removeFiles } from './files';
import { settleReports, tellReporters } from './reports';
import { giveBackRoom, switchBlock } from './room';

const { mediaItems } = schema;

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
  const answers = await db.transaction(async (tx) => {
    const changed = await tx
      .update(mediaItems)
      // The live screen asks for "what became visible since"; approving or unhiding counts as new.
      .set({ ...flags, ...(showsNow ? { readyAt: new Date() } : {}) })
      .where(and(eq(mediaItems.eventId, eventId), inArray(mediaItems.id, ids), isNotNull(mediaItems.readyAt)))
      .returning({ id: mediaItems.id });
    // Hiding or showing a photo also answers whoever reported it.
    return flags.isHidden === undefined ? [] : settleReports(tx, changed.map(({ id }) => id), flags.isHidden ? 'removed' : 'kept');
  });
  await tellReporters(answers);
}

/** Deletes for good: rows, originals, thumbnails and clean copies. */
export async function deleteMedia(eventId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  const { keys, answers } = await db.transaction(async (tx) => {
    const mine = await tx.select({ id: mediaItems.id }).from(mediaItems).where(and(eq(mediaItems.eventId, eventId), inArray(mediaItems.id, ids))).orderBy(mediaItems.id).for('update');
    const answers = await settleReports(tx, mine.map(({ id }) => id), 'removed');
    const rows = await tx
      .delete(mediaItems)
      .where(and(eq(mediaItems.eventId, eventId), inArray(mediaItems.id, ids)))
      .returning();
    await giveBackRoom(tx, eventId, rows);
    return { keys: await noteDropped(tx, rows), answers };
  });
  await removeFiles(keys);
  await tellReporters(answers);
}

/** Stops a phone from adding anything and takes its pictures out of sight. Undoing it brings them back as they were. */
export async function setGuestBlocked(eventId: string, guestId: string, isBlocked: boolean): Promise<void> {
  const db = await getDb();
  await db.transaction((tx) => switchBlock(tx, eventId, guestId, isBlocked));
  if (isBlocked) await dropBookings(eventId, [guestId]);
}
