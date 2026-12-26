import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, lt, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { isAllowed, usesShot } from '@/lib/event-rules';
import { readDuration } from '@/lib/media-duration';
import { baseMimeType, extensionFor, isTooLong, matchesSignature, MAX_BYTES, MAX_THUMBNAIL_BYTES, type MediaKind } from '@/lib/media-rules';
import { PLANS } from '@/lib/plans';
import { getDb, schema, type Transaction } from '@/server/db';
import { isUniqueViolation } from '@/server/db/errors';
import type { EventRow, GuestSessionRow, MediaItemRow } from '@/server/db/schema';
import type { GuestErrorCode } from '@/server/http/responses';
import { noteDropped, removeFiles } from '@/server/media/files';
import { countArrival, giveBackRoom, isStale, takeRoom } from '@/server/media/room';
import { getStorage, storageKeys, type UploadTarget } from '@/server/storage';
import { DAY_MS, tookItInTime } from './late';
import { makeThumbnail } from './thumbnail';

const { guestSessions, mediaItems } = schema;

export const uploadRequestSchema = z.object({
  clientId: z.uuid(),
  kind: z.enum(['PHOTO', 'VIDEO', 'AUDIO']),
  source: z.enum(['camera', 'upload']),
  mimeType: z.string().max(120),
  sizeBytes: z.number().int().positive(),
  thumbnailBytes: z.number().int().positive().max(MAX_THUMBNAIL_BYTES).nullish(),
  cleanBytes: z.number().int().positive().max(MAX_BYTES.PHOTO).nullish(),
  width: z.number().int().positive().max(20_000).nullish(),
  height: z.number().int().positive().max(20_000).nullish(),
  durationMs: z.number().int().nonnegative().max(DAY_MS).nullish(),
  capturedAt: z.iso.datetime({ offset: true }),
  filename: z.string().trim().max(200).nullish(),
  caption: z.string().trim().max(200).nullish(),
});
export type UploadRequest = z.infer<typeof uploadRequestSchema>;

export interface UploadTargets {
  original: UploadTarget;
  thumbnail: UploadTarget | null;
  clean: UploadTarget | null;
}

export type ReserveResult =
  | { ok: true; mediaId: string; done: boolean; shotsUsed: number; targets: UploadTargets | null }
  | { ok: false; code: GuestErrorCode };

class Rejected extends Error {
  constructor(readonly code: GuestErrorCode) {
    super(code);
  }
}

/**
 * Books a place for one file and returns links to send it to. Sending the same
 * clientId again never uses a second shot: it returns fresh links for the same
 * booking, or says the file already arrived.
 */
export async function reserveUpload(event: EventRow, guest: GuestSessionRow, input: UploadRequest): Promise<ReserveResult> {
  const extension = extensionFor(input.kind, input.mimeType);
  if (!extension || input.sizeBytes > MAX_BYTES[input.kind]) return { ok: false, code: 'bad_file' };

  const existing = await findByClientId(guest.id, input.clientId);
  if (existing && !(existing.status === 'pending' && isStale(existing))) return resume(existing, guest, input);
  // Its room may have gone to others in the meantime. Booking it again finds out.
  if (existing) await discard(existing);

  if (!isAllowed(event, input.kind, input.source)) return { ok: false, code: 'not_allowed' };
  if (isTooLong(input.kind, input.durationMs, PLANS[event.tier].maxVideoSeconds)) return { ok: false, code: 'too_long' };
  const capturedAt = clampCaptureTime(new Date(input.capturedAt));
  if (!event.isActive && !tookItInTime(event, capturedAt)) return { ok: false, code: 'paused' };

  const id = randomUUID();
  const contentType = baseMimeType(input.mimeType);
  const wantsClean = Boolean(input.cleanBytes) && event.keepOriginals && PLANS[event.tier].keepOriginals;
  const storedBytes = input.sizeBytes + (input.thumbnailBytes ?? 0) + (wantsClean ? input.cleanBytes! : 0);

  try {
    const db = await getDb();
    const { item, shotsUsed } = await db.transaction(async (tx) => {
      const phone = await takeShot(tx, event, guest, input.kind);
      const problem = await takeRoom(tx, event, { id: guest.id, hasPlace: phone.hasPlace }, storedBytes);
      if (problem) throw new Rejected(problem);
      const [inserted] = await tx
        .insert(mediaItems)
        .values({
          id,
          eventId: event.id,
          guestSessionId: guest.id,
          clientId: input.clientId,
          type: input.kind,
          source: input.source,
          storageKey: storageKeys.original(event.id, id, extension),
          thumbnailKey: input.thumbnailBytes ? storageKeys.thumbnail(event.id, id) : null,
          cleanKey: wantsClean ? storageKeys.clean(event.id, id) : null,
          originalFilename: input.filename || `${input.kind.toLowerCase()}.${extension}`,
          mimeType: contentType,
          sizeBytes: input.sizeBytes,
          storedBytes,
          width: input.width,
          height: input.height,
          durationMs: input.durationMs,
          caption: input.caption || null,
          isApproved: !event.requireModeration,
          capturedAt,
        })
        .returning();
      return { item: inserted!, shotsUsed: phone.shotsUsed };
    });
    return { ok: true, mediaId: item.id, done: false, shotsUsed, targets: await signTargets(item, input) };
  } catch (error) {
    if (error instanceof Rejected) return { ok: false, code: error.code };
    // Two tabs or a tab and the background worker sent the same shot at once: the first one booked it.
    if (isUniqueViolation(error, 'media_items_client_idx')) {
      const winner = await findByClientId(guest.id, input.clientId);
      if (winner) return resume(winner, guest, input);
    }
    throw error;
  }
}

/** Uses up one shot, only if there is one left. Kinds that cost none pass through here too, which locks the phone's row for the rest. */
async function takeShot(tx: Transaction, event: EventRow, guest: GuestSessionRow, kind: MediaKind): Promise<Pick<GuestSessionRow, 'shotsUsed' | 'hasPlace'>> {
  const cost = usesShot(kind) ? 1 : 0;
  const limit = cost === 0 ? null : event.shotLimitPerGuest;
  const [row] = await tx
    .update(guestSessions)
    .set({ shotsUsed: sql`${guestSessions.shotsUsed} + ${cost}`, lastSeenAt: new Date() })
    .where(and(eq(guestSessions.id, guest.id), limit === null ? undefined : lt(guestSessions.shotsUsed, limit)))
    .returning({ shotsUsed: guestSessions.shotsUsed, hasPlace: guestSessions.hasPlace });
  if (row) return row;
  // A new guest code sends phones away that had sent nothing yet. This one may join again.
  const [known] = await tx.select({ id: guestSessions.id }).from(guestSessions).where(eq(guestSessions.id, guest.id));
  throw new Rejected(known ? 'shot_limit' : 'session_required');
}

async function findByClientId(guestId: string, clientId: string): Promise<MediaItemRow | null> {
  const db = await getDb();
  const [item] = await db
    .select()
    .from(mediaItems)
    .where(and(eq(mediaItems.guestSessionId, guestId), eq(mediaItems.clientId, clientId)))
    .limit(1);
  return item ?? null;
}

async function resume(item: MediaItemRow, guest: GuestSessionRow, input: UploadRequest): Promise<ReserveResult> {
  const db = await getDb();
  const [current] = await db
    .select({ shotsUsed: guestSessions.shotsUsed })
    .from(guestSessions)
    .where(eq(guestSessions.id, guest.id));
  const shotsUsed = current?.shotsUsed ?? guest.shotsUsed;
  if (item.status === 'ready') return { ok: true, mediaId: item.id, done: true, shotsUsed, targets: null };
  if (item.sizeBytes !== input.sizeBytes) return { ok: false, code: 'bad_file' };
  return { ok: true, mediaId: item.id, done: false, shotsUsed, targets: await signTargets(item, input) };
}

async function signTargets(item: MediaItemRow, input: UploadRequest): Promise<UploadTargets> {
  const storage = getStorage();
  // Asking again must not bring more than was booked. Then only the picture itself goes.
  const extras = (input.thumbnailBytes ?? 0) + (item.cleanKey ? (input.cleanBytes ?? 0) : 0);
  const asBooked = item.sizeBytes + extras <= item.storedBytes;
  const jpeg = (key: string | null, bytes: number | null | undefined) =>
    asBooked && key && bytes ? storage.signUpload({ key, contentType: 'image/jpeg', contentLength: bytes }) : null;
  const [original, thumbnail, clean] = await Promise.all([
    storage.signUpload({ key: item.storageKey, contentType: item.mimeType, contentLength: item.sizeBytes }),
    jpeg(item.thumbnailKey, input.thumbnailBytes),
    jpeg(item.cleanKey, input.cleanBytes),
  ]);
  return { original, thumbnail, clean };
}

/** A phone with the wrong date should not put its photos in 1970 or next year. */
function clampCaptureTime(capturedAt: Date): Date {
  const now = Date.now();
  const tenYears = 10 * 365 * DAY_MS;
  if (capturedAt.getTime() > now + 5 * 60_000 || capturedAt.getTime() < now - tenYears) return new Date(now);
  return capturedAt;
}

export type CompleteResult = { ok: true; mediaId: string } | { ok: false; code: GuestErrorCode };

/** Checks what actually landed in storage before anyone can see it. */
export async function completeUpload(event: EventRow, guest: GuestSessionRow, mediaId: string): Promise<CompleteResult> {
  const db = await getDb();
  const [item] = await db
    .select()
    .from(mediaItems)
    .where(and(eq(mediaItems.id, mediaId), eq(mediaItems.guestSessionId, guest.id)))
    .limit(1);
  // The booking can be dropped while the file is on its way. The phone must not forget the photo then, but book it again.
  if (!item) return { ok: false, code: 'missing_file' };
  if (item.status === 'ready') return { ok: true, mediaId: item.id };

  const storage = getStorage();
  const stored = await storage.head(item.storageKey);
  if (!stored || stored.size !== item.sizeBytes) return { ok: false, code: 'missing_file' };

  if (!matchesSignature(await storage.readBytes(item.storageKey, 0, Math.min(16, item.sizeBytes)), item.mimeType)) {
    await discard(item);
    return { ok: false, code: 'bad_file' };
  }
  // The phone's word was enough to book. What counts is what the file says.
  const measured =
    item.type === 'PHOTO' ? null : await readDuration((start, length) => storage.readBytes(item.storageKey, start, length), item.sizeBytes, item.mimeType);
  if (isTooLong(item.type, measured, PLANS[event.tier].maxVideoSeconds)) {
    await discard(item);
    // After a refund the pass takes no clips at all.
    return { ok: false, code: isAllowed(event, item.type, item.source) ? 'too_long' : 'not_allowed' };
  }

  const [thumbnailKey, cleanKey] = await Promise.all([settleThumbnail(item), keepIfPresent(item.cleanKey)]);
  try {
    const arrived = await db.transaction(async (tx) => {
      const [ready] = await tx
        .update(mediaItems)
        .set({ status: 'ready', readyAt: new Date(), thumbnailKey, cleanKey, durationMs: item.durationMs ?? measured })
        .where(and(eq(mediaItems.id, item.id), eq(mediaItems.status, 'pending')))
        .returning({ id: mediaItems.id });
      if (!ready) return false;
      const problem = await countArrival(tx, event, item);
      if (problem) throw new Rejected(problem);
      return true;
    });
    if (arrived) return { ok: true, mediaId: item.id };
  } catch (error) {
    if (!(error instanceof Rejected)) throw error;
    await discard(item);
    return { ok: false, code: error.code };
  }

  // Finished by another request, or dropped while we were looking at it.
  const [kept] = await db.select({ id: mediaItems.id }).from(mediaItems).where(eq(mediaItems.id, item.id));
  if (kept) return { ok: true, mediaId: item.id };
  // Made above, after the rest was cleared away.
  if (thumbnailKey) await removeFiles([thumbnailKey]);
  return { ok: false, code: 'missing_file' };
}

async function keepIfPresent(key: string | null): Promise<string | null> {
  return key && (await getStorage().head(key)) ? key : null;
}

/** Phones send their own small version. When one could not, the server makes it. */
async function settleThumbnail(item: MediaItemRow): Promise<string | null> {
  const sent = await keepIfPresent(item.thumbnailKey);
  if (sent || item.type !== 'PHOTO') return sent;
  const key = storageKeys.thumbnail(item.eventId, item.id);
  return (await makeThumbnail(item.storageKey, key)) ? key : null;
}

/** Long enough for any upload. A phone that comes back later books its photo again. */
const ABANDONED_AFTER_MS = 2 * DAY_MS;

/** Bookings whose file never came. Returns how many were dropped. */
export async function dropAbandonedUploads(now: Date, limit: number): Promise<number> {
  const db = await getDb();
  const abandoned = await db
    .select()
    .from(mediaItems)
    .where(and(eq(mediaItems.status, 'pending'), lt(mediaItems.createdAt, new Date(now.getTime() - ABANDONED_AFTER_MS))))
    .orderBy(asc(mediaItems.createdAt))
    .limit(limit);
  for (const item of abandoned) await discard(item);
  return abandoned.length;
}

/** For phones that were blocked or sent away: they will not finish these. */
export async function dropBookings(eventId: string, guestIds: string[]): Promise<void> {
  if (guestIds.length > 0) await dropPending(eventId, inArray(mediaItems.guestSessionId, guestIds));
}

/** Drops a booking with whatever was stored for it, and gives the shot back. */
const discard = (item: MediaItemRow) => dropPending(item.eventId, eq(mediaItems.id, item.id));

/** Only ever bookings. Files that have arrived are for the hosts to delete. */
async function dropPending(eventId: string, which: SQL): Promise<void> {
  const db = await getDb();
  const keys = await db.transaction(async (tx) => {
    const dropped = await tx
      .delete(mediaItems)
      .where(and(eq(mediaItems.eventId, eventId), eq(mediaItems.status, 'pending'), which))
      .returning();
    if (dropped.length === 0) return [];
    const shots = new Map<string, number>();
    for (const item of dropped) if (usesShot(item.type)) shots.set(item.guestSessionId, (shots.get(item.guestSessionId) ?? 0) + 1);
    await giveBackRoom(tx, eventId, dropped);
    for (const [guestId, taken] of [...shots].sort(([a], [b]) => (a < b ? -1 : 1))) {
      await tx
        .update(guestSessions)
        .set({ shotsUsed: sql`greatest(0, ${guestSessions.shotsUsed} - ${taken})` })
        .where(eq(guestSessions.id, guestId));
    }
    return noteDropped(tx, dropped);
  });
  await removeFiles(keys);
}
