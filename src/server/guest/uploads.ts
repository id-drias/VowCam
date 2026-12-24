import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, asc, eq, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { isAllowed, usesShot } from '@/lib/event-rules';
import { baseMimeType, extensionFor, matchesSignature, MAX_BYTES, MAX_THUMBNAIL_BYTES } from '@/lib/media-rules';
import { PLANS } from '@/lib/plans';
import { getDb, schema, type Transaction } from '@/server/db';
import { isUniqueViolation } from '@/server/db/errors';
import type { EventRow, GuestSessionRow, MediaItemRow } from '@/server/db/schema';
import type { GuestErrorCode } from '@/server/http/responses';
import { getStorage, storageKeys, type UploadTarget } from '@/server/storage';
import { makeThumbnail } from './thumbnail';

const { events, guestSessions, mediaItems } = schema;

/** Phones that were offline when the camera closed have this long to send what they already took. */
const LATE_UPLOAD_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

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
  durationMs: z.number().int().nonnegative().max(10 * 60_000).nullish(),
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
  if (existing) return resume(existing, guest, input);

  if (!isAllowed(event, input.kind, input.source)) return { ok: false, code: 'not_allowed' };
  const capturedAt = clampCaptureTime(new Date(input.capturedAt));
  if (!event.isActive && !tookItInTime(event, capturedAt)) return { ok: false, code: 'paused' };

  const id = randomUUID();
  const contentType = baseMimeType(input.mimeType);
  const wantsClean = Boolean(input.cleanBytes) && event.keepOriginals && PLANS[event.tier].keepOriginals;

  try {
    const db = await getDb();
    const { item, shotsUsed } = await db.transaction(async (tx) => {
      const used = usesShot(input.kind) ? await takeShot(tx, event, guest) : guest.shotsUsed;
      await countMedia(tx, event);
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
          width: input.width,
          height: input.height,
          durationMs: input.durationMs,
          caption: input.caption || null,
          isApproved: !event.requireModeration,
          capturedAt,
        })
        .returning();
      return { item: inserted!, shotsUsed: used };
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

/** Uses up one shot, only if there is one left. */
async function takeShot(tx: Transaction, event: EventRow, guest: GuestSessionRow): Promise<number> {
  const limit = event.shotLimitPerGuest;
  const [row] = await tx
    .update(guestSessions)
    .set({ shotsUsed: sql`${guestSessions.shotsUsed} + 1`, lastSeenAt: new Date() })
    .where(and(eq(guestSessions.id, guest.id), limit === null ? undefined : lt(guestSessions.shotsUsed, limit)))
    .returning({ shotsUsed: guestSessions.shotsUsed });
  if (!row) throw new Rejected('shot_limit');
  return row.shotsUsed;
}

async function countMedia(tx: Transaction, event: EventRow): Promise<void> {
  const { maxMedia } = PLANS[event.tier];
  const [row] = await tx
    .update(events)
    .set({ mediaCount: sql`${events.mediaCount} + 1` })
    .where(and(eq(events.id, event.id), maxMedia === null ? undefined : lt(events.mediaCount, maxMedia)))
    .returning({ id: events.id });
  if (!row) throw new Rejected('roll_full');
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
  const jpeg = (key: string | null, bytes: number | null | undefined) =>
    key && bytes ? storage.signUpload({ key, contentType: 'image/jpeg', contentLength: bytes }) : null;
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

function tookItInTime(event: EventRow, capturedAt: Date): boolean {
  if (!event.closedAt) return false;
  const closed = event.closedAt.getTime();
  return capturedAt.getTime() <= closed && Date.now() <= closed + LATE_UPLOAD_DAYS * DAY_MS;
}

export type CompleteResult = { ok: true; mediaId: string } | { ok: false; code: GuestErrorCode };

/** Checks what actually landed in storage before anyone can see it. */
export async function completeUpload(guest: GuestSessionRow, mediaId: string): Promise<CompleteResult> {
  const db = await getDb();
  const [item] = await db
    .select()
    .from(mediaItems)
    .where(and(eq(mediaItems.id, mediaId), eq(mediaItems.guestSessionId, guest.id)))
    .limit(1);
  if (!item) return { ok: false, code: 'not_found' };
  if (item.status === 'ready') return { ok: true, mediaId: item.id };

  const storage = getStorage();
  const stored = await storage.head(item.storageKey);
  if (!stored || stored.size !== item.sizeBytes) return { ok: false, code: 'missing_file' };

  if (!matchesSignature(await storage.readStart(item.storageKey, 16), item.mimeType)) {
    await discard(item);
    return { ok: false, code: 'bad_file' };
  }

  const [thumbnailKey, cleanKey] = await Promise.all([settleThumbnail(item), keepIfPresent(item.cleanKey)]);
  await db
    .update(mediaItems)
    .set({ status: 'ready', readyAt: new Date(), thumbnailKey, cleanKey })
    .where(and(eq(mediaItems.id, item.id), eq(mediaItems.status, 'pending')));
  return { ok: true, mediaId: item.id };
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

/** Bookings whose file never came, long after any phone would still be trying. Returns how many were dropped. */
export async function dropAbandonedUploads(now: Date, limit: number): Promise<number> {
  const db = await getDb();
  const abandoned = await db
    .select()
    .from(mediaItems)
    .where(and(eq(mediaItems.status, 'pending'), lt(mediaItems.createdAt, new Date(now.getTime() - LATE_UPLOAD_DAYS * DAY_MS))))
    .orderBy(asc(mediaItems.createdAt))
    .limit(limit);
  for (const item of abandoned) await discard(item);
  return abandoned.length;
}

/** Drops a booking with whatever was stored for it, and gives the shot back. */
async function discard(item: MediaItemRow): Promise<void> {
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [removed] = await tx.delete(mediaItems).where(eq(mediaItems.id, item.id)).returning({ id: mediaItems.id });
    if (!removed) return;
    if (usesShot(item.type)) {
      await tx
        .update(guestSessions)
        .set({ shotsUsed: sql`greatest(0, ${guestSessions.shotsUsed} - 1)` })
        .where(eq(guestSessions.id, item.guestSessionId));
    }
    await tx
      .update(events)
      .set({ mediaCount: sql`greatest(0, ${events.mediaCount} - 1)` })
      .where(eq(events.id, item.eventId));
  });
  await getStorage().remove([item.storageKey, item.thumbnailKey, item.cleanKey].filter((key): key is string => key !== null));
}
