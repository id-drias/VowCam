/**
 * Fills the app with a demo host, three events at different stages, and an
 * album of drawn party photos. Run it again any time to start fresh: it only
 * ever touches the demo host's own events.
 */
import './load-env';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { readableCode } from '@/lib/ids';
import { extensionFor, type MediaKind } from '@/lib/media-rules';
import { guestUrl } from '@/lib/guest-url';
import { SHOT_IDEAS } from '@/lib/film';
import { sceneById, SCENES } from '@/lib/scenes';
import { addDays, zonedToInstant } from '@/lib/time';
import { databaseHandle, getDb, schema } from '@/server/db';
import type { EventRow, NewEventRow } from '@/server/db/schema';
import { config } from '@/server/env';
import { deleteEvent } from '@/server/events/mutations';
import { issueGuestToken } from '@/server/guest/token';
import { getStorage, storageKeys } from '@/server/storage';
import { takeDemoPhoto } from './demo/photos';
import { hum } from './demo/voice';

const DEMO_EMAIL = 'demo@example.com';
const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const GUESTS = ['Nora', 'Uncle Karim', 'Léa', 'Sami', 'ياسمين', 'Grandma Rosa', 'DJ Mehdi', null, 'Tom & Inés'];

const { events, guestSessions, mediaItems, users } = schema;
const dateInZone = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(date);
const today = dateInZone(new Date());

async function main() {
  if (config().isProduction && !process.argv.includes('--force')) {
    throw new Error('This looks like production. Add --force if you really want demo events there.');
  }
  const host = await freshDemoHost();

  const wedding = await addEvent({
    hostId: host.id,
    slug: 'demo-wedding',
    title: 'Nora & Sami',
    eventDate: addDays(today, -1),
    welcomeMessage: 'Shoot first, dance later. The worse the photo, the better.',
    accentColor: '#d93a24',
    mode: 'hybrid',
    filmLook: 'golden',
    tier: 'pro',
    keepOriginals: true,
    requireModeration: true,
    shotLimitPerGuest: 25,
    prompts: SHOT_IDEAS.slice(0, 8),
  });
  await fillWedding(wedding);

  const birthday = await addEvent({
    hostId: host.id,
    slug: 'demo-birthday',
    title: 'Yasmine turns 30',
    eventDate: today,
    accentColor: '#6c3fc5',
    mode: 'disposable',
    filmLook: 'party',
    tier: 'standard',
    shotLimitPerGuest: 25,
    revealAt: zonedToInstant(`${addDays(today, 1)}T10:00`, TIME_ZONE),
    prompts: SHOT_IDEAS.slice(0, 6),
  });
  await fillBirthday(birthday);

  const office = await addEvent({
    hostId: host.id,
    slug: 'demo-office',
    title: 'Summer party 4B',
    eventDate: addDays(today, 21),
    accentColor: '#1a7d44',
    mode: 'disposable',
    filmLook: 'golden',
    shotLimitPerGuest: 10,
    revealAt: zonedToInstant(`${addDays(today, 22)}T10:00`, TIME_ZONE),
  });

  const base = config().appUrl ?? 'http://localhost:3000';
  console.log(`
Demo events are ready.

  Dashboard   ${base}/sign-in   email: ${DEMO_EMAIL}
  Open album  ${guestUrl(base, wedding)}#photos
  Countdown   ${guestUrl(base, birthday)}#photos
  Camera      ${guestUrl(base, office)}
`);
}

async function freshDemoHost() {
  const db = await getDb();
  const existing = await db.query.users.findFirst({ where: eq(users.email, DEMO_EMAIL) });
  if (existing) {
    for (const event of await db.select().from(events).where(eq(events.hostId, existing.id))) await deleteEvent(event);
    return existing;
  }
  const [host] = await db.insert(users).values({ id: randomUUID(), name: 'Demo host', email: DEMO_EMAIL, emailVerified: true }).returning();
  return host!;
}

async function addEvent(values: Omit<NewEventRow, 'joinCode' | 'timezone'>): Promise<EventRow> {
  const db = await getDb();
  const [event] = await db.insert(events).values({ ...values, timezone: TIME_ZONE, joinCode: readableCode() }).returning();
  return event!;
}

async function addGuests(event: EventRow, names: (string | null)[]): Promise<string[]> {
  const db = await getDb();
  const rows = names.map((displayName) => {
    const id = randomUUID();
    return { id, eventId: event.id, displayName, tokenHash: issueGuestToken(id).tokenHash };
  });
  await db.insert(guestSessions).values(rows);
  return rows.map((row) => row.id);
}

interface DemoItem {
  guestId: string;
  kind: MediaKind;
  mimeType: string;
  original: Buffer;
  thumbnail?: Buffer;
  width?: number;
  height?: number;
  durationMs?: number;
  capturedAt: Date;
  flags?: { isApproved?: boolean; isHidden?: boolean; isFeatured?: boolean };
}

const storedBytes = (item: DemoItem) => item.original.length + (item.thumbnail?.length ?? 0);

async function addMedia(event: EventRow, items: DemoItem[]): Promise<void> {
  const db = await getDb();
  const storage = getStorage();
  for (const item of items) {
    const id = randomUUID();
    const extension = extensionFor(item.kind, item.mimeType)!;
    const storageKey = storageKeys.original(event.id, id, extension);
    const thumbnailKey = item.thumbnail ? storageKeys.thumbnail(event.id, id) : null;
    await storage.write(storageKey, item.original, item.mimeType);
    if (thumbnailKey) await storage.write(thumbnailKey, item.thumbnail!, 'image/jpeg');
    await db.insert(mediaItems).values({
      id,
      eventId: event.id,
      guestSessionId: item.guestId,
      clientId: randomUUID(),
      type: item.kind,
      status: 'ready',
      source: 'camera',
      storageKey,
      thumbnailKey,
      originalFilename: `demo.${extension}`,
      mimeType: item.mimeType,
      sizeBytes: item.original.length,
      storedBytes: storedBytes(item),
      width: item.width ?? null,
      height: item.height ?? null,
      durationMs: item.durationMs ?? null,
      capturedAt: item.capturedAt,
      readyAt: item.capturedAt,
      ...item.flags,
    });
  }
  const total = items.reduce((sum, item) => sum + storedBytes(item), 0);
  const senders = new Set(items.map((item) => item.guestId));
  await db.update(events).set({ mediaCount: items.length, storageBytes: total, guestCount: senders.size }).where(eq(events.id, event.id));
  // Shot counters on the guests' phones match what they sent.
  for (const guestId of senders) {
    const shotsUsed = items.filter((item) => item.guestId === guestId && item.kind !== 'AUDIO').length;
    await db.update(guestSessions).set({ shotsUsed, hasPlace: true }).where(eq(guestSessions.id, guestId));
  }
}

/** Party photos spread over one evening, oldest first. */
async function shootEvening(event: EventRow, guests: string[], count: number, start: Date): Promise<DemoItem[]> {
  const items: DemoItem[] = [];
  for (let i = 0; i < count; i++) {
    const photo = await takeDemoPhoto(SCENES[(i * 5 + Math.floor(i / SCENES.length)) % SCENES.length]!, event.filmLook, event.eventDate, i * 7919 + 13);
    items.push({
      guestId: guests[(i * 4) % guests.length]!,
      kind: 'PHOTO',
      mimeType: 'image/jpeg',
      ...photo,
      capturedAt: new Date(start.getTime() + i * 9.5 * 60_000),
    });
  }
  return items;
}

async function fillWedding(event: EventRow): Promise<void> {
  const guests = await addGuests(event, GUESTS);
  const start = zonedToInstant(`${event.eventDate}T16:30`, TIME_ZONE)!;
  const photos = await shootEvening(event, guests, 34, start);
  for (const favourite of [3, 10, 16, 25]) photos[favourite]!.flags = { isFeatured: true };
  for (const waiting of [31, 32, 33]) photos[waiting]!.flags = { isApproved: false };
  photos[20]!.flags = { isHidden: true };

  const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
  const notes: DemoItem[] = [
    { tune: [0, 4, 7, 12, 7, 4, 0], guest: 5, minute: 71 },
    { tune: [0, 0, 2, 0, 5, 4, 0, 0, 2, 0, 7, 5], guest: 1, minute: 158 },
    { tune: [7, 5, 4, 5, 7, 9, 7], guest: 4, minute: 240 },
  ].map(({ tune, guest, minute }) => {
    const { bytes, durationMs } = hum(tune);
    return { guestId: guests[guest]!, kind: 'AUDIO', mimeType: 'audio/wav', original: bytes, durationMs, capturedAt: at(minute) };
  });
  await addMedia(event, [...photos, ...notes, ...(await demoClips(guests, at))]);
}

async function fillBirthday(event: EventRow): Promise<void> {
  const guests = await addGuests(event, GUESTS.slice(0, 5));
  await addMedia(event, await shootEvening(event, guests, 14, new Date(Date.now() - 3 * 3_600_000)));
}

async function demoClips(guests: string[], at: (minutes: number) => Date): Promise<DemoItem[]> {
  const file = path.join(import.meta.dirname, 'demo', 'sparklers.mp4');
  if (!existsSync(file)) return [];
  const { thumbnail } = await takeDemoPhoto(sceneById('sparklers'), 'golden', null, 1);
  return [{ guestId: guests[6]!, kind: 'VIDEO', mimeType: 'video/mp4', original: await readFile(file), thumbnail, width: 540, height: 720, durationMs: 4000, capturedAt: at(275) }];
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await (await databaseHandle().catch(() => null))?.close();
}
