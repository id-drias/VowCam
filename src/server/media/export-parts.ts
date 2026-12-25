import 'server-only';
import { asc, eq } from 'drizzle-orm';
import { getDb, schema } from '@/server/db';
import type { EventRow, ExportPartRow } from '@/server/db/schema';
import { PART_BYTES, planExport, readCleanSizes, splitIntoParts, type ExportFile } from './export';
import { listForExport, type ExportRow } from './queries';

const { events, exportParts } = schema;

export interface AlbumPart {
  number: number;
  files: ExportFile[];
  /** Handed out before. Its files stay in it, whatever happens to the rest of the album. */
  given: boolean;
}

/** Parts that were handed out, as they were, and everything else in new ones around them. */
function arrange(event: EventRow, rows: ExportRow[], cleanSizes: Map<string, number>, given: ExportPartRow[], maxBytes: number): AlbumPart[] {
  const files = given.flatMap((part) => part.files);
  const names = new Map(files.filter((file) => !file.leftOut).map((file) => [file.key, file.name]));
  const album = planExport(event, rows, cleanSizes, names, files.map((file) => file.name));
  const byKey = new Map(album.map((file) => [file.key, file]));
  const parts: AlbumPart[] = given.map((part) => ({
    number: part.number,
    // What the hosts have hidden or deleted since is left out.
    files: part.files.flatMap(({ key, leftOut }) => (leftOut ? [] : (byKey.get(key) ?? []))),
    given: true,
  }));

  const used = new Set(given.map((part) => part.number));
  let number = 0;
  for (const rest of splitIntoParts(album.filter((file) => !names.has(file.key)), maxBytes)) {
    do number++;
    while (used.has(number));
    parts.push({ number, files: rest, given: false });
  }
  return parts.filter((part) => part.files.length > 0).sort((a, b) => a.number - b.number);
}

/** What there is to download right now. */
export async function listParts(event: EventRow, maxBytes = PART_BYTES): Promise<AlbumPart[]> {
  const db = await getDb();
  const [rows, given] = await Promise.all([
    listForExport(event.id),
    db.select().from(exportParts).where(eq(exportParts.eventId, event.id)).orderBy(asc(exportParts.number)),
  ]);
  return arrange(event, rows, await readCleanSizes(rows), given, maxBytes);
}

/**
 * Hands out one part and remembers what is in it. Without that, a photo hidden
 * or sent in between two downloads moves the others along, and one of them ends
 * up in neither ZIP. An album that fits in one ZIP is always complete, so there
 * is nothing to remember.
 */
export async function takePart(event: EventRow, number: number, maxBytes = PART_BYTES): Promise<{ files: ExportFile[]; isOnly: boolean } | null> {
  // Asking storage takes a while, so it happens before anything is locked.
  const cleanSizes = await readCleanSizes(await listForExport(event.id));
  const db = await getDb();
  return db.transaction(async (tx) => {
    // One at a time: two parts asked for at once must not be worked out from different albums.
    await tx.select({ id: events.id }).from(events).where(eq(events.id, event.id)).for('update');
    const given = await tx.select().from(exportParts).where(eq(exportParts.eventId, event.id)).orderBy(asc(exportParts.number));
    const parts = arrange(event, await listForExport(event.id, tx), cleanSizes, given, maxBytes);
    const part = parts.find((candidate) => candidate.number === number);
    if (!part) return null;

    const isOnly = parts.length === 1 && given.length === 0;
    const before = given.find((row) => row.number === number);
    if (before) {
      // This download may be the one the hosts keep, so what it lacks must be able to come back elsewhere.
      const handedOut = new Set(part.files.map((file) => file.key));
      const files = before.files.map((file) => (handedOut.has(file.key) ? file : { ...file, leftOut: true as const }));
      await tx.update(exportParts).set({ files }).where(eq(exportParts.id, before.id));
    } else if (!isOnly) {
      await tx.insert(exportParts).values({ eventId: event.id, number, files: part.files.map(({ key, name }) => ({ key, name })) });
    }
    return { files: part.files, isOnly };
  });
}
