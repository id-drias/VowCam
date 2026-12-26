import 'server-only';
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, not, or, sql, type SQL } from 'drizzle-orm';
import type { FirstGalleryPage, FirstHostPage, GalleryPage, GuestSummary, HostFilter, HostGalleryPage, MediaView } from '@/lib/media-view';
import type { MediaKind } from '@/lib/media-rules';
import { getDb, schema, type Executor } from '@/server/db';
import type { MediaItemRow, ReportRow } from '@/server/db/schema';
import { getStorage } from '@/server/storage';
import { downloadName } from './names';

const { guestSessions, mediaItems, reports } = schema;

export const PAGE_SIZE = 48;

type Row = { item: MediaItemRow; by: string | null };

/** Hidden one by one, or because the host blocked the phone it came from. Needs guest_sessions joined. */
const outOfSight = or(eq(mediaItems.isHidden, true), eq(guestSessions.isBlocked, true))!;
const inSight = not(outOfSight);

/** The only definition of "guests may see this". Every public query goes through it. */
function visibleToGuests(eventId: string): SQL {
  return and(eq(mediaItems.eventId, eventId), eq(mediaItems.status, 'ready'), eq(mediaItems.isApproved, true), inSight)!;
}

async function toView({ item, by }: Row): Promise<MediaView> {
  const storage = getStorage();
  const fileName = downloadName(item, by);
  const [url, thumbnailUrl, downloadUrl] = await Promise.all([
    storage.signDownload(item.storageKey),
    item.thumbnailKey ? storage.signDownload(item.thumbnailKey) : null,
    storage.signDownload(item.storageKey, { downloadAs: fileName }),
  ]);
  return {
    id: item.id,
    kind: item.type,
    url,
    thumbnailUrl,
    downloadUrl,
    fileName,
    mimeType: item.mimeType,
    width: item.width,
    height: item.height,
    durationMs: item.durationMs,
    capturedAt: item.capturedAt.toISOString(),
    by,
    isFeatured: item.isFeatured,
  };
}

/** Cursors carry the sort key, so new uploads never shift or repeat a page. */
function encodeCursor(item: MediaItemRow): string {
  return Buffer.from(`${item.capturedAt.toISOString()}|${item.id}`).toString('base64url');
}

function decodeCursor(cursor: string | null): { capturedAt: Date; id: string } | null {
  if (!cursor) return null;
  const [time, id] = Buffer.from(cursor, 'base64url').toString().split('|');
  const capturedAt = new Date(time ?? '');
  return id && !Number.isNaN(capturedAt.getTime()) && /^[0-9a-f-]{36}$/.test(id) ? { capturedAt, id } : null;
}

async function newestFirst(where: SQL | undefined, cursor: string | null): Promise<{ rows: Row[]; nextCursor: string | null }> {
  const db = await getDb();
  const after = decodeCursor(cursor);
  const rows = await db
    .select({ item: mediaItems, by: guestSessions.displayName })
    .from(mediaItems)
    .innerJoin(guestSessions, eq(guestSessions.id, mediaItems.guestSessionId))
    .where(
      and(
        where,
        after
          ? or(
              lt(mediaItems.capturedAt, after.capturedAt),
              and(eq(mediaItems.capturedAt, after.capturedAt), lt(mediaItems.id, after.id)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(mediaItems.capturedAt), desc(mediaItems.id))
    .limit(PAGE_SIZE + 1);
  const page = rows.slice(0, PAGE_SIZE);
  return { rows: page, nextCursor: rows.length > PAGE_SIZE ? encodeCursor(page.at(-1)!.item) : null };
}

export async function listForGuests(eventId: string, kind: MediaKind | null, cursor: string | null): Promise<GalleryPage> {
  const where = and(visibleToGuests(eventId), kind ? eq(mediaItems.type, kind) : undefined);
  const { rows, nextCursor } = await newestFirst(where, cursor);
  return { items: await Promise.all(rows.map(toView)), nextCursor };
}

const MAX_FAVOURITES = 24;

/** Opening the gallery: the hosts' favourites and the newest of everything. */
export async function openGallery(eventId: string): Promise<FirstGalleryPage> {
  const db = await getDb();
  const [favourites, newest] = await Promise.all([
    db
      .select({ item: mediaItems, by: guestSessions.displayName })
      .from(mediaItems)
      .innerJoin(guestSessions, eq(guestSessions.id, mediaItems.guestSessionId))
      .where(and(visibleToGuests(eventId), eq(mediaItems.isFeatured, true), ne(mediaItems.type, 'AUDIO')))
      .orderBy(asc(mediaItems.capturedAt), asc(mediaItems.id))
      .limit(MAX_FAVOURITES),
    listForGuests(eventId, null, null),
  ]);
  return { ...newest, favourites: await Promise.all(favourites.map(toView)) };
}

const HOST_VIEWS: Record<HostFilter, SQL> = {
  all: inSight,
  pending: and(eq(mediaItems.isApproved, false), inSight)!,
  approved: and(eq(mediaItems.isApproved, true), inSight)!,
  featured: and(eq(mediaItems.isFeatured, true), inSight)!,
  hidden: outOfSight,
  reported: sql`exists (select 1 from ${reports} where ${reports.mediaItemId} = ${mediaItems.id} and ${reports.resolvedAt} is null)`,
};

export interface HostQuery {
  filter: HostFilter;
  kind: MediaKind | null;
  guestId: string | null;
  cursor: string | null;
}

export async function listForHost(eventId: string, { filter, kind, guestId, cursor }: HostQuery): Promise<HostGalleryPage> {
  const where = and(
    eq(mediaItems.eventId, eventId),
    eq(mediaItems.status, 'ready'),
    HOST_VIEWS[filter],
    kind ? eq(mediaItems.type, kind) : undefined,
    guestId ? eq(mediaItems.guestSessionId, guestId) : undefined,
  );
  const { rows, nextCursor } = await newestFirst(where, cursor);
  const open = await openReports(rows.map((row) => row.item.id));
  const items = await Promise.all(
    rows.map(async (row) => ({
      ...(await toView(row)),
      guestId: row.item.guestSessionId,
      sizeBytes: row.item.sizeBytes,
      isApproved: row.item.isApproved,
      isHidden: row.item.isHidden,
      hasClean: row.item.cleanKey !== null,
      reports: (open.get(row.item.id) ?? []).map(({ reason, message }) => ({ reason, message })),
    })),
  );
  return { items, nextCursor };
}

/** Open reports about these files. */
async function openReports(mediaIds: string[]): Promise<Map<string, ReportRow[]>> {
  const found = new Map<string, ReportRow[]>();
  if (mediaIds.length === 0) return found;
  const db = await getDb();
  const rows = await db.select().from(reports).where(and(inArray(reports.mediaItemId, mediaIds), isNull(reports.resolvedAt))).orderBy(asc(reports.createdAt));
  for (const row of rows) found.set(row.mediaItemId!, [...(found.get(row.mediaItemId!) ?? []), row]);
  return found;
}

/** Opening the host's gallery: the first page, the totals for every filter, and who took part. */
export async function openHostGallery(eventId: string, query: Omit<HostQuery, 'cursor'>): Promise<FirstHostPage> {
  const [page, counts, guests] = await Promise.all([
    listForHost(eventId, { ...query, cursor: null }),
    countForHost(eventId),
    listContributors(eventId),
  ]);
  return { ...page, counts, guests };
}

async function countForHost(eventId: string): Promise<Record<HostFilter, number>> {
  const db = await getDb();
  const only = (condition: SQL) => sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
  const [row] = await db
    .select({
      all: only(HOST_VIEWS.all),
      pending: only(HOST_VIEWS.pending),
      approved: only(HOST_VIEWS.approved),
      featured: only(HOST_VIEWS.featured),
      hidden: only(HOST_VIEWS.hidden),
      reported: only(HOST_VIEWS.reported),
    })
    .from(mediaItems)
    .innerJoin(guestSessions, eq(guestSessions.id, mediaItems.guestSessionId))
    .where(and(eq(mediaItems.eventId, eventId), eq(mediaItems.status, 'ready')));
  return row!;
}

/** Guests who sent something, busiest first. */
export async function listContributors(eventId: string): Promise<GuestSummary[]> {
  const db = await getDb();
  const items = sql<number>`count(${mediaItems.id})`.mapWith(Number);
  return db
    .select({ id: guestSessions.id, name: guestSessions.displayName, items, isBlocked: guestSessions.isBlocked })
    .from(guestSessions)
    .innerJoin(mediaItems, and(eq(mediaItems.guestSessionId, guestSessions.id), eq(mediaItems.status, 'ready')))
    .where(eq(guestSessions.eventId, eventId))
    .groupBy(guestSessions.id)
    .orderBy(desc(items), asc(guestSessions.createdAt));
}

/**
 * For the live screen: everything that became visible after `since`, oldest
 * first. Approval can come long after upload, so the host's click counts too.
 */
export async function listSince(eventId: string, since: Date | null, limit: number): Promise<MediaView[]> {
  const db = await getDb();
  const rows = await db
    .select({ item: mediaItems, by: guestSessions.displayName })
    .from(mediaItems)
    .innerJoin(guestSessions, eq(guestSessions.id, mediaItems.guestSessionId))
    .where(
      and(
        visibleToGuests(eventId),
        ne(mediaItems.type, 'AUDIO'),
        isNotNull(mediaItems.readyAt),
        since ? gt(mediaItems.readyAt, since) : undefined,
      ),
    )
    .orderBy(desc(mediaItems.readyAt))
    .limit(limit);
  return Promise.all(rows.reverse().map(toView));
}

/** Which of these are no longer for guests to see: hidden, deleted, or from a phone the host blocked. */
export async function findGone(eventId: string, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const db = await getDb();
  const rows = await db
    .select({ id: mediaItems.id })
    .from(mediaItems)
    .innerJoin(guestSessions, eq(guestSessions.id, mediaItems.guestSessionId))
    .where(and(visibleToGuests(eventId), inArray(mediaItems.id, ids)));
  const visible = new Set(rows.map((row) => row.id));
  return ids.filter((id) => !visible.has(id));
}

export interface ExportRow {
  item: MediaItemRow;
  by: string | null;
}

/** Everything the ZIP holds: all that is not hidden, oldest first. */
export async function listForExport(eventId: string, executor?: Executor): Promise<ExportRow[]> {
  const db = executor ?? (await getDb());
  return db
    .select({ item: mediaItems, by: guestSessions.displayName })
    .from(mediaItems)
    .innerJoin(guestSessions, eq(guestSessions.id, mediaItems.guestSessionId))
    .where(and(eq(mediaItems.eventId, eventId), eq(mediaItems.status, 'ready'), inSight))
    .orderBy(asc(mediaItems.capturedAt), asc(mediaItems.id));
}
