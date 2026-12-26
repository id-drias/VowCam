import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buffer as streamToBuffer } from 'node:stream/consumers';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { GET as live } from '@/app/api/e/[slug]/live/route';
import { GET as media } from '@/app/api/e/[slug]/media/route';
import { calendarFile } from '@/lib/calendar';
import { HOST_FILTERS, LIVE_LIBRARY, type GalleryPage, type LiveResponse } from '@/lib/media-view';
import { getDb } from '@/server/db';
import { events, mediaItems, type EventRow } from '@/server/db/schema';
import { removeCover, setCover } from '@/server/events/cover';
import { revealNow } from '@/server/events/mutations';
import { planExport, readCleanSizes, splitIntoParts, streamZip, type ExportFile } from '@/server/media/export';
import { listParts, takePart } from '@/server/media/export-parts';
import { deleteMedia, flagMedia, setGuestBlocked } from '@/server/media/mutations';
import { downloadName, safeFileName } from '@/server/media/names';
import { listContributors, listForExport, listForHost, openHostGallery, PAGE_SIZE, type ExportRow } from '@/server/media/queries';
import { getStorage } from '@/server/storage';
import { readEvent, seedEvent, withTestApp } from '../helpers/app';
import { jpeg, joinAs, phone } from '../helpers/guest';

withTestApp();

type SlugHandler = (request: Request, context: { params: Promise<{ slug: string }> }) => Promise<Response>;

const ask = async (handler: SlugHandler, event: EventRow, query = '', key: string | null = event.joinCode) => {
  const response = await handler(
    new Request(`http://localhost:3000/x?${query}`, { headers: key ? { 'X-Event-Key': key } : {} }),
    { params: Promise.resolve({ slug: event.slug }) },
  );
  return { status: response.status, body: await response.json() };
};
const everything = { filter: 'all', kind: null, guestId: null, cursor: null } as const;

async function eventWithPhotos(count: number, overrides = {}) {
  const event = await seedEvent({ tier: 'standard', shotLimitPerGuest: null, ...overrides });
  const { body } = await joinAs(event, { key: event.joinCode, displayName: 'Nora' });
  const guest = phone(event, body.token);
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const result = await guest.shoot({ capturedAt: new Date(Date.now() - (count - i) * 60_000).toISOString() });
    ids.push(result.mediaId!);
  }
  return { event, guest, guestId: body.guest.id, ids };
}

describe('the reveal', () => {
  it('gives nothing away before the time, then opens for everyone', async () => {
    const { event } = await eventWithPhotos(2, { revealAt: new Date(Date.now() + 3_600_000) });
    const before = await ask(media, event);
    expect(before.status).toBe(423);
    expect(JSON.stringify(before.body)).not.toContain('storage');
    expect(before.body).toMatchObject({ error: 'locked', mediaCount: 2 });
    expect((await ask(live, event)).body).toMatchObject({ locked: true, items: [], mediaCount: 2 });

    await revealNow(event.id);
    expect((await ask(media, event)).body.items).toHaveLength(2);
    expect((await ask(live, event)).body.items).toHaveLength(2);
  });

  it('stays closed to people without the code', async () => {
    const { event } = await eventWithPhotos(1);
    expect((await ask(media, event, '', null)).status).toBe(403);
    expect((await ask(live, event, '', 'WRONG1')).status).toBe(403);
  });
});

describe('what guests see', () => {
  it('pages newest first without gaps or repeats', async () => {
    const { event } = await eventWithPhotos(1);
    const db = await getDb();
    const [template] = await db.select().from(mediaItems).where(eq(mediaItems.eventId, event.id));
    // Many shots share a second at a party, so ties must page correctly too.
    const rows = Array.from({ length: PAGE_SIZE * 2 + 5 }, (_, i) => ({
      ...template!,
      id: crypto.randomUUID(),
      clientId: crypto.randomUUID(),
      capturedAt: new Date(1_800_000_000_000 + Math.floor(i / 7) * 1000),
    }));
    await db.insert(mediaItems).values(rows);

    const seen: string[] = [];
    let cursor = '';
    let pages = 0;
    do {
      const { body } = (await ask(media, event, `cursor=${cursor}`)) as { body: GalleryPage };
      seen.push(...body.items.map((item) => item.id));
      cursor = body.nextCursor ?? '';
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toHaveLength(PAGE_SIZE * 2 + 6);
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('hides what is unapproved, hidden, or from a blocked phone', async () => {
    const { event, ids, guestId } = await eventWithPhotos(3, { requireModeration: true });
    const visible = async () => ((await ask(media, event)).body as GalleryPage).items.map((item) => item.id);
    expect(await visible()).toEqual([]);
    expect((await listForHost(event.id, { ...everything, filter: 'pending' })).items).toHaveLength(3);

    await flagMedia(event.id, ids, { isApproved: true });
    expect(await visible()).toHaveLength(3);
    await flagMedia(event.id, [ids[0]!], { isHidden: true });
    expect(await visible()).toHaveLength(2);

    await setGuestBlocked(event.id, guestId, true);
    expect(await visible()).toEqual([]);
    expect((await listForHost(event.id, { ...everything, filter: 'hidden' })).items).toHaveLength(3);
    await setGuestBlocked(event.id, guestId, false);
    expect(await visible()).toHaveLength(2);
    expect(await listContributors(event.id)).toMatchObject([{ name: 'Nora', items: 3, isBlocked: false }]);
  });

  it('reaches the live screen when approved, however late that is', async () => {
    const { event, ids } = await eventWithPhotos(2, { requireModeration: true });
    const first = (await ask(live, event)).body;
    expect(first.items).toEqual([]);
    await flagMedia(event.id, [ids[0]!], { isApproved: true });
    const next = (await ask(live, event, `since=${encodeURIComponent(first.serverTime)}`)).body;
    expect(next.items.map((item: { id: string }) => item.id)).toEqual([ids[0]]);
    const after = (await ask(live, event, `since=${encodeURIComponent(next.serverTime)}`)).body;
    expect(after.items).toEqual([]);
  });

  it('takes a hidden or deleted photo off the projector at the next question', async () => {
    const { event, ids, guestId } = await eventWithPhotos(3);
    const gone = async () => (await ask(live, event, `since=${new Date().toISOString()}&showing=${ids.join(',')},not-an-id`)).body.gone;
    expect(await gone()).toEqual([]);
    await flagMedia(event.id, [ids[0]!], { isHidden: true });
    await deleteMedia(event.id, [ids[1]!]);
    expect(await gone()).toEqual([ids[0], ids[1]]);
    await setGuestBlocked(event.id, guestId, true);
    expect(await gone()).toEqual(ids);
  });

  it('puts starred photos on the first page, and only there', async () => {
    const { event, ids } = await eventWithPhotos(3);
    await flagMedia(event.id, [ids[1]!, ids[2]!], { isFeatured: true });
    await flagMedia(event.id, [ids[2]!], { isHidden: true });
    expect((await ask(media, event)).body.favourites.map((item: { id: string }) => item.id)).toEqual([ids[1]]);
    expect((await ask(media, event, 'type=photo')).body.favourites).toEqual([]);
  });
});

describe('the host gallery', () => {
  it('counts every filter the way the filter itself works', async () => {
    const { event, ids, guestId } = await eventWithPhotos(5, { requireModeration: true });
    await flagMedia(event.id, ids.slice(0, 3), { isApproved: true });
    await flagMedia(event.id, [ids[0]!], { isFeatured: true });
    await flagMedia(event.id, [ids[1]!], { isHidden: true });

    const query = { kind: null, guestId: null };
    const { counts, guests, items } = await openHostGallery(event.id, { ...query, filter: 'all' });
    expect(counts).toEqual({ all: 4, pending: 2, approved: 2, featured: 1, hidden: 1, reported: 0 });
    expect(items).toHaveLength(4);
    expect(guests).toEqual([{ id: guestId, name: 'Nora', items: 5, isBlocked: false }]);
    for (const filter of HOST_FILTERS) {
      expect((await listForHost(event.id, { ...query, filter, cursor: null })).items).toHaveLength(counts[filter]);
    }
  });
});

describe('the cover photo', () => {
  const withGps = async () => sharp(await jpeg(2400, 1800)).withExif({ IFD3: { GPSLatitude: '36/1 45/1 0/1', GPSLatitudeRef: 'N' } }).toBuffer();

  it('is stored small, without its location, and replaces the old file', async () => {
    const event = await seedEvent();
    const source = await withGps();
    expect((await sharp(source).metadata()).exif).toBeDefined();

    expect(await setCover(event, new Uint8Array(source))).toContain('/api/storage/');
    const first = await readEvent(event.id);
    const stored = await sharp(await streamToBuffer(await getStorage().read(first.coverKey!))).metadata();
    expect([stored.width, stored.height, stored.exif]).toEqual([1600, 1200, undefined]);

    await setCover(first, new Uint8Array(source));
    const second = await readEvent(event.id);
    expect(second.coverKey).not.toBe(first.coverKey);
    expect(await getStorage().head(first.coverKey!)).toBeNull();

    await removeCover(second);
    expect((await readEvent(event.id)).coverKey).toBeNull();
    expect(await getStorage().head(second.coverKey!)).toBeNull();
  });

  it('refuses anything that is not a picture and keeps the old one', async () => {
    const event = await seedEvent();
    await setCover(event, new Uint8Array(await jpeg()));
    const before = await readEvent(event.id);
    for (const junk of ['hello', '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>', '']) {
      expect(await setCover(before, new TextEncoder().encode(junk))).toBeNull();
    }
    expect((await readEvent(event.id)).coverKey).toBe(before.coverKey);
    expect(await getStorage().head(before.coverKey!)).not.toBeNull();
  });
});

describe('host clean-up', () => {
  it('deletes files for good and only inside their own event', async () => {
    const mine = await eventWithPhotos(2);
    const theirs = await eventWithPhotos(1);
    const db = await getDb();
    const [row] = await db.select().from(mediaItems).where(eq(mediaItems.id, mine.ids[0]!));

    await deleteMedia(mine.event.id, [mine.ids[0]!, theirs.ids[0]!]);
    await flagMedia(mine.event.id, theirs.ids, { isHidden: true });
    expect(await getStorage().head(row!.storageKey)).toBeNull();
    expect(await getStorage().head(row!.thumbnailKey!)).toBeNull();
    expect((await readEvent(mine.event.id)).mediaCount).toBe(1);
    expect((await ask(media, theirs.event)).body.items).toHaveLength(1);
  });
});

/** Opens the ZIP with whatever this computer has, so the check does not rely on the library that wrote it. */
function unpack(file: string, folder: string): void {
  const tools: [string, string[]][] = [
    ['unzip', ['-q', file, '-d', folder]],
    ['python3', ['-I', '-m', 'zipfile', '-e', file, folder]],
    // The tar that comes with Windows and macOS reads ZIP files too.
    ['tar', ['-xf', file, '-C', folder]],
  ];
  const opened = tools.some(([tool, args]) => {
    try {
      execFileSync(tool, args, { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  });
  expect(opened).toBe(true);
}

describe('the live screen in a big album', () => {
  it('renews as many links as the screen keeps pictures', async () => {
    const { event, ids } = await eventWithPhotos(1);
    const db = await getDb();
    const [first] = await db.select().from(mediaItems).where(eq(mediaItems.id, ids[0]!));
    const copies = Array.from({ length: LIVE_LIBRARY + 5 }, (_, i) => ({
      ...first!, id: randomUUID(), clientId: randomUUID(), readyAt: new Date(first!.readyAt!.getTime() + (i + 1) * 1000),
    }));
    await db.insert(mediaItems).values(copies);
    const { items } = (await ask(live, event)).body as LiveResponse;
    expect(items.map((item) => item.id)).toEqual(copies.slice(-LIVE_LIBRARY).map((copy) => copy.id));
  });

  it('catches up on everything that came in while the laptop had no connection', async () => {
    const { event, ids } = await eventWithPhotos(1);
    const { serverTime } = (await ask(live, event)).body as LiveResponse;
    const db = await getDb();
    const [first] = await db.select().from(mediaItems).where(eq(mediaItems.id, ids[0]!));
    // The hosts can approve a whole batch in one go, so many share a moment.
    const missed = Array.from({ length: 120 }, (_, i) => ({
      ...first!, id: randomUUID(), clientId: randomUUID(), readyAt: new Date(Date.parse(serverTime) + 1000 + Math.floor(i / 60) * 1000),
    }));
    await db.insert(mediaItems).values(missed);
    const { items } = (await ask(live, event, `since=${encodeURIComponent(serverTime)}`)).body as LiveResponse;
    expect(items.map((item) => item.id).sort()).toEqual(missed.map((item) => item.id).sort());
  });
});

describe('an album in several ZIPs', () => {
  /** Two photos to a part. */
  async function bigAlbum(count: number) {
    const album = await eventWithPhotos(count);
    const [{ item }] = (await listForExport(album.event.id)) as [ExportRow];
    const event = await readEvent(album.event.id);
    const idsIn = (files: ExportFile[]) => files.map((file) => file.key.split('/')[2]!);
    return {
      ...album,
      take: async (number: number) => idsIn((await takePart(event, number, item.sizeBytes * 2))?.files ?? []),
      list: async () => (await listParts(event, item.sizeBytes * 2)).map(({ number, files, given }) => ({ number, ids: idsIn(files), given })),
    };
  }

  it('loses no photo when one is hidden between two downloads', async () => {
    const { event, ids, take } = await bigAlbum(6);
    const downloaded = await take(1);
    expect(downloaded).toEqual(ids.slice(0, 2));
    await flagMedia(event.id, [ids[0]!], { isHidden: true });
    downloaded.push(...(await take(2)), ...(await take(3)));
    expect(downloaded).toEqual(ids);
  });

  it('puts a photo that arrives late in a part of its own, wherever it belongs in the evening', async () => {
    const { guest, ids, take, list } = await bigAlbum(4);
    const downloaded = [...(await take(1)), ...(await take(2))];
    const { mediaId: late } = await guest.shoot({ capturedAt: new Date(Date.now() - 60 * 60_000).toISOString() });
    expect(await list()).toEqual([
      { number: 1, ids: ids.slice(0, 2), given: true },
      { number: 2, ids: ids.slice(2), given: true },
      { number: 3, ids: [late], given: false },
    ]);
    expect([...downloaded, ...(await take(3))].sort()).toEqual([...ids, late].sort());
  });

  it('brings a photo along that was hidden during the first download', async () => {
    const { event, ids, take } = await bigAlbum(5);
    await flagMedia(event.id, [ids[1]!], { isHidden: true });
    const downloaded = await take(1);
    await flagMedia(event.id, [ids[1]!], { isHidden: false });
    downloaded.push(...(await take(2)), ...(await take(3)));
    expect(downloaded.sort()).toEqual([...ids].sort());
  });

  it('gives the same part again, in any order, without what the hosts deleted', async () => {
    const { event, ids, take, list } = await bigAlbum(6);
    expect(await take(3)).toEqual(ids.slice(4));
    expect(await take(1)).toEqual(ids.slice(0, 2));
    await deleteMedia(event.id, [ids[0]!, ids[2]!, ids[3]!]);
    expect(await take(1)).toEqual([ids[1]]);
    expect(await list()).toEqual([
      { number: 1, ids: [ids[1]], given: true },
      { number: 3, ids: ids.slice(4), given: true },
    ]);
    expect(await take(2)).toEqual([]);
  });

  it('brings back in a new part what a second download of the first one left out', async () => {
    const { event, guest, ids, take, list } = await bigAlbum(5);
    await take(1);
    await flagMedia(event.id, [ids[0]!], { isHidden: true });
    // The first download broke off, so this one is what the hosts really have.
    const downloaded = await take(1);
    await flagMedia(event.id, [ids[0]!], { isHidden: false });
    await guest.shoot();
    for (const { number } of (await list()).slice(1)) downloaded.push(...(await take(number)));
    expect(downloaded).toEqual(expect.arrayContaining(ids));
    const names = (await listParts(event)).flatMap((part) => part.files.map((file) => file.name));
    expect(new Set(names).size).toBe(6);
  });

  it('works out two parts asked for at once from the same album', async () => {
    const { ids, take } = await bigAlbum(6);
    expect((await Promise.all([take(1), take(2), take(3), take(1)])).slice(0, 3).flat()).toEqual(ids);
  });

  it('never uses a name twice, and keeps one folder when the event is renamed', async () => {
    const { event, guest, take } = await bigAlbum(4);
    const db = await getDb();
    const sameSecond = new Date('2027-06-12T19:04:33.100Z');
    await db.update(mediaItems).set({ capturedAt: sameSecond }).where(eq(mediaItems.eventId, event.id));
    await take(1);
    await db.update(events).set({ title: 'Another name' }).where(eq(events.id, event.id));
    await guest.shoot();
    await db.update(mediaItems).set({ capturedAt: sameSecond }).where(eq(mediaItems.eventId, event.id));
    const names = (await listParts(await readEvent(event.id))).flatMap((part) => part.files.map((file) => file.name.toLowerCase()));
    expect(names).toHaveLength(5);
    expect(new Set(names).size).toBe(5);
    expect(new Set(names.map((name) => name.split('/')[0])).size).toBe(1);
  });

  it('remembers nothing for an album that fits in one', async () => {
    const { event, ids } = await eventWithPhotos(3);
    const row = await readEvent(event.id);
    expect(await takePart(row, 1)).toMatchObject({ isOnly: true });
    await flagMedia(event.id, [ids[0]!], { isHidden: true });
    expect(await listParts(row)).toMatchObject([{ number: 1, given: false }]);
    expect((await takePart(row, 1))?.files).toHaveLength(2);
    expect(await takePart(row, 2)).toBeNull();
    expect(await takePart(row, Number('x'))).toBeNull();
  });
});

describe('the ZIP', () => {
  it('holds every original, intact, with tidy names, at the promised size', async () => {
    const { event, ids } = await eventWithPhotos(4, { title: 'Léa & Samir / été', timezone: 'Europe/Paris' });
    await flagMedia(event.id, [ids[3]!], { isHidden: true });
    const db = await getDb();
    // Two photos in the same second must not overwrite each other.
    const sameSecond = new Date('2027-06-12T19:04:33.100Z');
    await db.update(mediaItems).set({ capturedAt: sameSecond }).where(eq(mediaItems.eventId, event.id));

    const clean = `events/${event.id}/${ids[0]}/clean.jpg`;
    await getStorage().write(clean, await jpeg(), 'image/jpeg');
    await db.update(mediaItems).set({ cleanKey: clean }).where(eq(mediaItems.id, ids[0]!));

    const rows = await listForExport(event.id);
    const files = planExport(await readEvent(event.id), rows, await readCleanSizes(rows));
    expect(files.map((file) => file.name).sort()).toEqual([
      'Léa Samir été/Photos without film look/2027-06-12 21.04.33 Nora.jpg',
      'Léa Samir été/Photos/2027-06-12 21.04.33 Nora (2).jpg',
      'Léa Samir été/Photos/2027-06-12 21.04.33 Nora (3).jpg',
      'Léa Samir été/Photos/2027-06-12 21.04.33 Nora.jpg',
    ]);

    const { stream, length } = streamZip(files);
    const bytes = Buffer.from(await new Response(stream).arrayBuffer());
    expect(BigInt(bytes.length)).toBe(length);

    const folder = await mkdtemp(path.join(tmpdir(), 'zip-'));
    const file = path.join(folder, 'a.zip');
    await writeFile(file, bytes);
    const unpacked = path.join(folder, 'out');
    await mkdir(unpacked);
    unpack(file, unpacked);
    const entries = await readdir(unpacked, { recursive: true, withFileTypes: true });
    const pictures = entries.filter((entry) => entry.isFile());
    expect(pictures).toHaveLength(4);
    for (const picture of pictures) {
      const start = (await readFile(path.join(picture.parentPath, picture.name))).subarray(0, 3);
      expect(start).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    }
    await rm(folder, { recursive: true });
  });

  it('splits big albums into parts that never drop a file', () => {
    const file = (size: number, i: number): ExportFile => ({ key: `k${i}`, name: `n${i}`, size, lastModified: new Date() });
    const files = [60, 50, 10, 300, 5, 95, 1].map(file);
    const parts = splitIntoParts(files, 100);
    expect(parts.map((part) => part.map((entry) => entry.size))).toEqual([[60], [50, 10], [300], [5, 95], [1]]);
    expect(splitIntoParts([], 100)).toEqual([]);
  });

  it('makes names every computer accepts', () => {
    expect(safeFileName('  ../..\\evil:*?"<>|.  ', 'Guest')).toBe('evil');
    expect(safeFileName('محمد وسارة', 'Guest')).toBe('محمد وسارة');
    expect(safeFileName('???', 'Guest')).toBe('Guest');
    expect(safeFileName('Con', 'Guest')).toBe('Con_');
    const item = { type: 'VIDEO', mimeType: 'video/quicktime', capturedAt: new Date('2027-06-12T22:30:00Z'), id: 'x' } as const;
    expect(downloadName(item, null, 'Africa/Algiers')).toBe('2027-06-12 23.30.00 Guest.mov');
  });
});

describe('the calendar reminder', () => {
  it('escapes text and folds long lines without breaking letters', () => {
    const title = 'Sarah, Léo; a very long name with accents éééééééééééééééééééééééééééééééééé: the photos develop';
    const file = calendarFile(
      { uid: 'reveal-1', title, description: 'a\nb', url: 'https://example.com', start: new Date('2027-06-13T08:00:00Z') },
      new Date('2027-01-01T00:00:00Z'),
    );
    expect(file).toContain('DTSTART:20270613T080000Z');
    expect(file).toContain('DESCRIPTION:a\\nb');
    for (const line of file.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(file.replaceAll('\r\n ', '')).toContain(`SUMMARY:${title.replace(',', '\\,').replace(';', '\\;')}`);
  });
});

it('keeps event totals honest', async () => {
  const { event } = await eventWithPhotos(2);
  const db = await getDb();
  expect((await db.select().from(events).where(eq(events.id, event.id)))[0]).toMatchObject({ mediaCount: 2, guestCount: 1 });
});
