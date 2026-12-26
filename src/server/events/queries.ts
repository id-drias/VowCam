import 'server-only';
import { and, count, desc, eq, sql } from 'drizzle-orm';
import { getDb, schema } from '@/server/db';
import type { EventRow } from '@/server/db/schema';

const { events, mediaItems, reports } = schema;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

export async function listHostEvents(hostId: string): Promise<EventRow[]> {
  const db = await getDb();
  return db.select().from(events).where(eq(events.hostId, hostId)).orderBy(desc(events.eventDate), desc(events.createdAt));
}

/** Returns the event only if this host owns it, so callers cannot forget the check. */
export async function getHostEvent(eventId: string, hostId: string): Promise<EventRow | null> {
  if (!isUuid(eventId)) return null;
  const db = await getDb();
  const [event] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.hostId, hostId)))
    .limit(1);
  return event ?? null;
}

export async function getEventBySlug(slug: string): Promise<EventRow | null> {
  const db = await getDb();
  const [event] = await db.select().from(events).where(eq(events.slug, slug.toLowerCase())).limit(1);
  return event ?? null;
}

export interface EventStats {
  photos: number;
  videos: number;
  audio: number;
  pendingReview: number;
  /** Files with a report nobody has answered. */
  reported: number;
  bytes: number;
}

export async function getEventStats(eventId: string): Promise<EventStats> {
  const db = await getDb();
  const only = (condition: ReturnType<typeof sql>) => sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
  const [row] = await db
    .select({
      photos: only(sql`${mediaItems.type} = 'PHOTO'`),
      videos: only(sql`${mediaItems.type} = 'VIDEO'`),
      audio: only(sql`${mediaItems.type} = 'AUDIO'`),
      pendingReview: only(sql`not ${mediaItems.isApproved} and not ${mediaItems.isHidden}`),
      reported: only(sql`exists (select 1 from ${reports} where ${reports.mediaItemId} = ${mediaItems.id} and ${reports.resolvedAt} is null)`),
      bytes: sql<number>`coalesce(sum(${mediaItems.sizeBytes}), 0)`.mapWith(Number),
      total: count(),
    })
    .from(mediaItems)
    .where(and(eq(mediaItems.eventId, eventId), eq(mediaItems.status, 'ready')));
  return row ?? { photos: 0, videos: 0, audio: 0, pendingReview: 0, reported: 0, bytes: 0 };
}
