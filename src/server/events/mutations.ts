import 'server-only';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { readableCode } from '@/lib/ids';
import { PLANS } from '@/lib/plans';
import { SLUG_MAX } from '@/lib/slug';
import { getDb, schema } from '@/server/db';
import { isUniqueViolation } from '@/server/db/errors';
import type { EventRow } from '@/server/db/schema';
import { closeCheckouts } from '@/server/payments';
import { getStorage } from '@/server/storage';
import type { EventInput } from './input';

const { events, mediaItems } = schema;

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
        // A perk of the Pro pass; the form hides it for everyone else.
        keepOriginals: input.keepOriginals && PLANS[event.tier].keepOriginals,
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

/** Develops the photos right away. Only ever moves the reveal earlier. */
export async function revealNow(eventId: string): Promise<void> {
  const db = await getDb();
  const now = new Date();
  await db
    .update(events)
    .set({ revealAt: now, updatedAt: now })
    .where(and(eq(events.id, eventId), gt(events.revealAt, now)));
}

/** Removes the event, every guest and every stored file. Payments stay in the books. */
export async function deleteEvent(event: EventRow): Promise<void> {
  // Nobody should pay for an event that is gone. If Stripe does not answer, a late payment is still recorded and reported.
  await closeCheckouts(event.id).catch((error) => console.error('[events] could not close open checkouts', error));

  const db = await getDb();
  const files = await db
    .select({ original: mediaItems.storageKey, thumbnail: mediaItems.thumbnailKey, clean: mediaItems.cleanKey })
    .from(mediaItems)
    .where(eq(mediaItems.eventId, event.id));
  const keys = files.flatMap((file) => [file.original, file.thumbnail, file.clean]).concat(event.coverKey);

  // Rows first: a failed file removal leaves orphans to clean up, never a gallery of broken photos.
  await db.delete(events).where(eq(events.id, event.id));
  await getStorage().remove(keys.filter((key): key is string => key !== null));
}

/** Adjusts the running total after items are deleted, never below zero. */
export const decreaseMediaCount = (by: number) => sql`greatest(0, ${events.mediaCount} - ${by})`;
