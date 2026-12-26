import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as calendar } from '@/app/api/e/[slug]/calendar/route';
import { GET as live } from '@/app/api/e/[slug]/live/route';
import { GET as state } from '@/app/api/e/[slug]/state/route';
import { PLANS } from '@/lib/plans';
import { getDb } from '@/server/db';
import { events, guestSessions, mediaItems, type EventRow } from '@/server/db/schema';
import { changeGuestCode } from '@/server/events/mutations';
import { WRONG_CODES } from '@/server/guest/access';
import { deleteMedia, setGuestBlocked } from '@/server/media/mutations';
import { BOOKING_HOLDS_MS } from '@/server/media/room';
import { getStorage } from '@/server/storage';
import { readEvent, seedEvent, withTestApp } from '../helpers/app';
import { mp4, webm } from '../helpers/clips';
import { jpeg, joinAs, phone } from '../helpers/guest';

withTestApp();

const MB = 1024 * 1024;
const album = (overrides = {}) => seedEvent({ mode: 'hybrid', tier: 'standard', shotLimitPerGuest: null, ...overrides });

async function newGuest(event: EventRow) {
  const { body } = await joinAs(event, { key: (await readEvent(event.id)).joinCode });
  return { ...phone(event, body.token), id: body.guest?.id, token: body.token, error: body.error };
}
const itemsOf = async (guestId: string) => (await getDb()).select().from(mediaItems).where(eq(mediaItems.guestSessionId, guestId));
const guestsOf = async (event: EventRow) => (await getDb()).select().from(guestSessions).where(eq(guestSessions.eventId, event.id));

/** The totals must always match what is really there. */
async function expectTrueTotals(event: EventRow) {
  const db = await getDb();
  const items = await db.select().from(mediaItems).where(eq(mediaItems.eventId, event.id));
  const ready = items.filter((item) => item.status === 'ready');
  const guests = await guestsOf(event);
  const placed = guests.filter((guest) => !guest.isBlocked && ready.some((item) => item.guestSessionId === guest.id));
  expect(guests.filter((guest) => guest.hasPlace).map((guest) => guest.id).sort()).toEqual(placed.map((guest) => guest.id).sort());
  expect(await readEvent(event.id)).toMatchObject({
    mediaCount: items.length,
    storageBytes: ready.reduce((sum, item) => sum + item.storedBytes, 0),
    guestCount: placed.length,
  });
}

/** Moves every booking of the event back in time. */
const ageBookings = async (event: EventRow) =>
  (await getDb()).update(mediaItems).set({ createdAt: new Date(Date.now() - BOOKING_HOLDS_MS - 1000) }).where(eq(mediaItems.eventId, event.id));

describe('storage', () => {
  const before = { ...PLANS.standard };
  afterEach(() => void Object.assign(PLANS.standard, before));

  it('stops at the size of the pass, and opens again with a bigger one or after deleting', async () => {
    Object.assign(PLANS.standard, { maxStorageBytes: 10 * MB, maxGuestBytes: 8 * MB });
    const event = await album({ storageBytes: 0 });
    const [anna, ben] = [await newGuest(event), await newGuest(event)];
    const big = Buffer.concat([await jpeg(), Buffer.alloc(5 * MB)]);
    const first = await anna.shoot({ bytes: big });
    expect(first.status).toBe(200);
    expect((await ben.reserve({ bytes: big })).body.error).toBe('storage_full');
    expect((await ben.shoot()).status).toBe(200);
    await expectTrueTotals(event);

    await deleteMedia(event.id, [first.mediaId!]);
    expect((await ben.shoot({ bytes: big })).status).toBe(200);
    expect((await anna.reserve({ bytes: big })).body.error).toBe('storage_full');
    await (await getDb()).update(events).set({ tier: 'pro' }).where(eq(events.id, event.id));
    expect((await anna.shoot({ bytes: big })).status).toBe(200);
    await expectTrueTotals(event);
  });

  it('does not let one guest use up everyone’s', async () => {
    Object.assign(PLANS.standard, { maxGuestBytes: 8 * MB });
    const event = await album();
    const [greedy, other] = [await newGuest(event), await newGuest(event)];
    const big = Buffer.concat([await jpeg(), Buffer.alloc(5 * MB)]);
    expect((await greedy.shoot({ bytes: big })).status).toBe(200);
    expect((await greedy.reserve({ bytes: big })).body.error).toBe('guest_full');
    expect((await greedy.shoot()).status).toBe(200);
    expect((await other.shoot({ bytes: big })).status).toBe(200);
  });

  it('is not overshot by everyone sending at once', async () => {
    Object.assign(PLANS.standard, { maxStorageBytes: 10 * MB });
    const event = await album();
    const guests = await Promise.all(Array.from({ length: 6 }, () => newGuest(event)));
    const bookings = await Promise.all(guests.map((guest) => guest.reserve({ sizeBytes: 3 * MB })));
    expect(bookings.filter((booking) => booking.status === 200)).toHaveLength(3);
    expect(bookings.filter((booking) => booking.body.error === 'storage_full')).toHaveLength(3);
    expect((await readEvent(event.id)).mediaCount).toBe(3);
  });

  it('cannot be filled for long by booking files and never sending them', async () => {
    Object.assign(PLANS.standard, { maxStorageBytes: 10 * MB });
    const event = await album();
    const [vandal, guest] = [await newGuest(event), await newGuest(event)];
    expect((await vandal.reserve({ sizeBytes: 9 * MB })).status).toBe(200);
    expect((await guest.reserve({ sizeBytes: 3 * MB })).body.error).toBe('storage_full');
    await ageBookings(event);
    expect((await guest.reserve({ sizeBytes: 3 * MB })).status).toBe(200);
  });

  it('cannot be stretched by booking now and sending later', async () => {
    Object.assign(PLANS.standard, { maxGuestBytes: 8 * MB });
    const event = await album();
    const guest = await newGuest(event);
    const big = Buffer.concat([await jpeg(), Buffer.alloc(5 * MB)]);
    const [first, second] = [randomUUID(), randomUUID()];
    // Sent, but not finished, so that no check has been made yet.
    const early = await guest.reserve({ clientId: first, bytes: big });
    await guest.send(early.body.targets!.original.url, big);
    await ageBookings(event);
    expect((await guest.shoot({ clientId: second, bytes: big })).status).toBe(200);
    expect((await guest.complete(early.body.mediaId)).body.error).toBe('guest_full');
    expect((await guest.reserve({ clientId: first, bytes: big })).body.error).toBe('guest_full');
    await expectTrueTotals(event);
    expect((await readEvent(event.id)).storageBytes).toBe(big.length);
  });

  it('is given again to a slow phone when there is still some', async () => {
    const event = await album({ shotLimitPerGuest: 3 });
    const guest = await newGuest(event);
    const [clientId, bytes] = [randomUUID(), await jpeg()];
    await guest.reserve({ clientId, bytes });
    await ageBookings(event);
    expect((await guest.shoot({ clientId, bytes })).status).toBe(200);
    expect((await guestsOf(event))[0]!.shotsUsed).toBe(1);
    await expectTrueTotals(event);
  });

  it('counts the small version and the clean copy, and signs for no more than was booked', async () => {
    const event = await album({ tier: 'pro', keepOriginals: true, mode: 'disposable' });
    const guest = await newGuest(event);
    const [clientId, bytes] = [randomUUID(), await jpeg()];
    const booked = await guest.reserve({ clientId, bytes, thumbnailBytes: 500, cleanBytes: 700 });
    expect(Object.values(booked.body.targets!).every(Boolean)).toBe(true);
    expect((await itemsOf(guest.id))[0]!.storedBytes).toBe(bytes.length + 1200);

    const greedy = await guest.reserve({ clientId, bytes, thumbnailBytes: 500, cleanBytes: 30 * MB });
    expect(greedy.body.targets).toMatchObject({ original: { method: 'PUT' }, thumbnail: null, clean: null });
  });
});

describe('the length of clips', () => {
  const send = (guest: Awaited<ReturnType<typeof newGuest>>, bytes: Buffer, durationMs?: number, mimeType = 'video/mp4') =>
    guest.shoot({ kind: 'VIDEO', source: 'upload', mimeType, bytes, durationMs });

  it('refuses a five-minute clip whether the phone admits it or not, and gives the shot back', async () => {
    const event = await album({ shotLimitPerGuest: 5 });
    const guest = await newGuest(event);
    expect((await send(guest, mp4(300), 300_000)).body.error).toBe('too_long');
    expect((await send(guest, mp4(900), 900_000)).body.error).toBe('too_long');
    for (const claim of [undefined, 12_000]) {
      const lied = await send(guest, mp4(300), claim);
      expect(lied.body.error).toBe('too_long');
      expect(lied.mediaId).toBeDefined();
    }
    expect((await send(guest, webm(300), undefined, 'video/webm')).body.error).toBe('too_long');
    expect(await itemsOf(guest.id)).toEqual([]);
    expect((await guestsOf(event))[0]).toMatchObject({ shotsUsed: 0, hasPlace: false });
    await expectTrueTotals(event);
  });

  it('removes the file of a clip that was too long', async () => {
    const guest = await newGuest(await album());
    const booking = await guest.reserve({ kind: 'VIDEO', source: 'upload', mimeType: 'video/mp4', bytes: mp4(300) });
    const [item] = await itemsOf(guest.id);
    await guest.send(booking.body.targets!.original.url, booking.bytes, 'video/mp4');
    expect(await getStorage().head(item!.storageKey)).not.toBeNull();
    await guest.complete(booking.body.mediaId);
    expect(await getStorage().head(item!.storageKey)).toBeNull();
  });

  it('follows the pass, takes what recorders really make, and notes the length', async () => {
    const [standard, pro] = [await newGuest(await album()), await newGuest(await album({ tier: 'pro' }))];
    expect((await send(standard, mp4(30.4), 30_600)).status).toBe(200);
    expect((await send(standard, mp4(55))).body.error).toBe('too_long');
    expect((await send(pro, mp4(55))).status).toBe(200);
    expect((await itemsOf(pro.id))[0]!.durationMs).toBe(55_000);
    // Browsers that record in fragments leave the length out.
    expect((await send(standard, mp4(20, { fragments: 'without length' }), 20_000)).status).toBe(200);
    expect((await send(standard, webm(null), 20_000, 'video/webm')).status).toBe(200);
  });

  it('gives the right reason when a refund took clips away', async () => {
    const event = await album();
    const guest = await newGuest(event);
    const booking = await guest.reserve({ kind: 'VIDEO', source: 'upload', mimeType: 'video/mp4', bytes: mp4(12) });
    await guest.send(booking.body.targets!.original.url, booking.bytes, 'video/mp4');
    await (await getDb()).update(events).set({ tier: 'free' }).where(eq(events.id, event.id));
    expect((await guest.complete(booking.body.mediaId)).body.error).toBe('not_allowed');
  });

  it('covers voice notes', async () => {
    const guest = await newGuest(await album({ tier: 'pro' }));
    const note = (seconds: number, claim?: number) => guest.shoot({ kind: 'AUDIO', mimeType: 'audio/mp4', bytes: mp4(seconds), durationMs: claim });
    expect((await note(90, 90_300)).status).toBe(200);
    expect((await note(600, 600_000)).body.error).toBe('too_long');
    expect((await note(600, 5_000)).body.error).toBe('too_long');
  });
});

describe('guest places', () => {
  it('are not used up by 150 phones that only join', async () => {
    const event = await album();
    for (let i = 0; i < 150; i++) expect((await joinAs(event)).response.status).toBe(200);
    expect((await readEvent(event.id)).guestCount).toBe(0);
    const real = await newGuest(event);
    expect((await real.shoot()).status).toBe(200);
    expect((await readEvent(event.id)).guestCount).toBe(1);
  });

  it('are held for an hour by phones that book a photo, and only taken by one that arrives', async () => {
    const event = await album({ tier: 'free' });
    const fakes = await Promise.all(Array.from({ length: 10 }, () => newGuest(event)));
    for (const fake of fakes) expect((await fake.reserve()).status).toBe(200);
    const real = await newGuest(event);
    expect((await real.reserve()).body.error).toBe('event_full');
    await ageBookings(event);
    expect((await real.shoot()).status).toBe(200);
    expect((await readEvent(event.id)).guestCount).toBe(1);
    await expectTrueTotals(event);
  });

  it('and the free album are not blocked for long by photos that never come', async () => {
    const event = await album({ tier: 'free' });
    const vandal = await newGuest(event);
    for (let i = 0; i < 25; i++) expect((await vandal.reserve()).status).toBe(200);
    const real = await newGuest(event);
    expect((await real.reserve()).body.error).toBe('roll_full');
    await ageBookings(event);
    expect((await real.shoot()).status).toBe(200);
    // Real photos do count, however old they are.
    for (let i = 0; i < 24; i++) await real.shoot();
    await ageBookings(event);
    expect((await real.reserve()).body.error).toBe('roll_full');
  });

  it('never throw away a photo that arrives after its hour', async () => {
    const event = await album({ tier: 'free', guestCount: 9 });
    const slow = await newGuest(event);
    const booking = await slow.reserve();
    await ageBookings(event);
    expect((await (await newGuest(event)).shoot()).status).toBe(200);
    await slow.send(booking.body.targets!.original.url, booking.bytes);
    expect((await slow.complete(booking.body.mediaId)).status).toBe(200);
    expect((await readEvent(event.id)).guestCount).toBe(11);
  });

  it('tell new phones at the door once all are taken, and let known ones carry on', async () => {
    const event = await album({ tier: 'free' });
    const guests = await Promise.all(Array.from({ length: 11 }, () => newGuest(event)));
    const results = await Promise.all(guests.map((guest) => guest.shoot()));
    expect(results.filter((result) => result.status === 200)).toHaveLength(10);
    expect(results.filter((result) => result.body.error === 'event_full')).toHaveLength(1);
    expect((await newGuest(event)).error).toBe('event_full');
    const inside = guests[results.findIndex((result) => result.status === 200)]!;
    expect((await inside.shoot()).status).toBe(200);
    await expectTrueTotals(event);
  });

  it('come back when the host deletes a guest’s last photo or blocks them', async () => {
    const event = await album();
    const [anna, ben] = [await newGuest(event), await newGuest(event)];
    const [one, two] = [await anna.shoot(), await anna.shoot()];
    await ben.shoot();
    await deleteMedia(event.id, [one.mediaId!]);
    expect((await readEvent(event.id)).guestCount).toBe(2);
    await deleteMedia(event.id, [two.mediaId!]);
    await expectTrueTotals(event);
    expect((await readEvent(event.id)).guestCount).toBe(1);

    const unfinished = await ben.reserve();
    await setGuestBlocked(event.id, ben.id, true);
    expect((await readEvent(event.id)).guestCount).toBe(0);
    expect((await itemsOf(ben.id)).map((item) => item.id)).not.toContain(unfinished.body.mediaId);
    await setGuestBlocked(event.id, ben.id, true);
    await expectTrueTotals(event);
    await setGuestBlocked(event.id, ben.id, false);
    await expectTrueTotals(event);
    expect((await readEvent(event.id)).guestCount).toBe(1);
    expect((await anna.shoot()).status).toBe(200);
    await expectTrueTotals(event);
  });

  it('keep true totals when everything happens at once', async () => {
    const event = await album({ tier: 'pro' });
    const guests = await Promise.all(Array.from({ length: 6 }, () => newGuest(event)));
    const first = await Promise.all(guests.map((guest) => guest.shoot()));
    await Promise.all([
      ...guests.map((guest) => guest.shoot()),
      deleteMedia(event.id, first.slice(0, 3).map((shot) => shot.mediaId!)),
      deleteMedia(event.id, first.slice(1, 5).map((shot) => shot.mediaId!)),
      setGuestBlocked(event.id, guests[5]!.id, true),
      guests[0]!.reserve(),
    ]);
    await expectTrueTotals(event);
  });
});

describe('a new guest code', () => {
  type Handler = (request: Request, context: { params: Promise<{ slug: string }> }) => Promise<Response>;
  const ask = async (handler: Handler, event: EventRow, headers: Record<string, string>) => {
    const response = await handler(new Request('http://localhost:3000/x', { headers }), { params: Promise.resolve({ slug: event.slug }) });
    return { status: response.status, error: ((await response.json()) as { error?: string }).error };
  };

  it('shuts out the old one and lets in guests who sent something', async () => {
    const event = await album();
    const [sender, looker] = [await newGuest(event), await newGuest(event)];
    await sender.shoot();
    const code = await changeGuestCode(event);
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(code).not.toBe(event.joinCode);
    expect((await joinAs(event)).body.error).toBe('code_required');
    expect((await sender.shoot()).status).toBe(200);
    expect((await looker.reserve()).body.error).toBe('code_required');
    expect((await ask(state, event, { Authorization: `Bearer ${looker.token}`, 'X-Event-Key': event.joinCode })).error).toBe('code_required');

    // With the new code the phone is told to join again, and nothing is lost.
    expect((await ask(state, event, { Authorization: `Bearer ${looker.token}`, 'X-Event-Key': code })).status).toBe(200);
    expect((await joinAs(event, { key: code })).response.status).toBe(200);
    await expectTrueTotals(event);
  });

  it('does not take phones and projectors with the old code for someone guessing', async () => {
    const event = await album();
    const code = await changeGuestCode(event);
    for (let i = 0; i < WRONG_CODES.limit + 20; i++) expect((await ask(live, event, { 'X-Event-Key': event.joinCode })).error).toBe('code_required');
    expect((await ask(live, event, { 'X-Event-Key': code })).status).toBe(200);
    // Twice replaced still counts as known.
    const newer = await changeGuestCode(await readEvent(event.id));
    for (const old of [event.joinCode, code]) expect((await ask(live, event, { 'X-Event-Key': old })).error).toBe('code_required');
    expect((await ask(live, event, { 'X-Event-Key': newer })).status).toBe(200);
  });

  it('keeps blocked phones out, and never tells them the new one', async () => {
    const event = await album({ revealAt: new Date(Date.now() + 3_600_000) });
    const pest = await newGuest(event);
    await pest.shoot();
    await setGuestBlocked(event.id, pest.id, true);
    const known = { Authorization: `Bearer ${pest.token}` };
    expect((await ask(live, event, { ...known, 'X-Event-Key': event.joinCode })).status).toBe(200);
    expect((await pest.reserve()).body.error).toBe('blocked');
    const code = await changeGuestCode(event);
    // Not even through the calendar entry, which holds the link to the album.
    const cookie = `guest_${event.id}=${pest.token}`;
    const reminder = (query: string) =>
      calendar(new Request(`http://localhost:3000/x?${query}`, { headers: { cookie } }), { params: Promise.resolve({ slug: event.slug }) });
    expect((await reminder(`k=${event.joinCode}`)).status).toBe(403);
    expect(await (await reminder(`k=${code}`)).text()).toContain(code);
    expect((await ask(live, event, { ...known, 'X-Event-Key': event.joinCode })).error).toBe('blocked');
    expect((await ask(live, event, known)).error).toBe('blocked');
    expect((await pest.reserve()).body.error).toBe('blocked');
    // The host can still change their mind.
    await setGuestBlocked(event.id, pest.id, false);
    expect((await pest.shoot()).status).toBe(200);
  });

  it('drops what a phone had only booked, so that it books again after joining', async () => {
    const event = await album();
    const guest = await newGuest(event);
    const booking = await guest.reserve();
    await guest.send(booking.body.targets!.original.url, booking.bytes);
    const [item] = await itemsOf(guest.id);
    const code = await changeGuestCode(event);
    expect((await guest.complete(booking.body.mediaId)).body.error).toBe('code_required');
    expect(await getStorage().head(item!.storageKey)).toBeNull();
    expect(await readEvent(event.id)).toMatchObject({ mediaCount: 0, guestCount: 0 });
    const again = await joinAs(event, { key: code });
    expect((await phone(event, again.body.token).shoot()).status).toBe(200);
    await expectTrueTotals(event);
  });

  it('sends strangers away even when storage does not answer', async () => {
    const event = await album();
    const stranger = await newGuest(event);
    for (let i = 0; i < 30; i++) await stranger.reserve();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const down = vi.spyOn(getStorage(), 'remove').mockRejectedValue(new Error('storage is down'));
    await changeGuestCode(event);
    expect(down).toHaveBeenCalledTimes(1);
    down.mockRestore();
    logged.mockRestore();
    expect(await guestsOf(event)).toEqual([]);
    await expectTrueTotals(event);
  });

  it('loses no photo that is just arriving', async () => {
    const event = await album();
    const guests = await Promise.all(Array.from({ length: 8 }, () => newGuest(event)));
    const bookings = await Promise.all(guests.map((guest) => guest.reserve()));
    await Promise.all(guests.map((guest, i) => guest.send(bookings[i]!.body.targets!.original.url, bookings[i]!.bytes)));
    const [, ...answers] = await Promise.all([changeGuestCode(event), ...guests.map((guest, i) => guest.complete(bookings[i]!.body.mediaId))]);
    const db = await getDb();
    for (const [i, answer] of answers.entries()) {
      // Told "yes" means it is there. Anything else, and the phone keeps the photo and tries again.
      const [item] = await db.select().from(mediaItems).where(and(eq(mediaItems.id, bookings[i]!.body.mediaId), eq(mediaItems.status, 'ready')));
      expect(answer.status === 200).toBe(item !== undefined);
      if (item) expect(await getStorage().head(item.storageKey)).not.toBeNull();
      else expect(['code_required', 'missing_file', 'session_required']).toContain(answer.body.error);
    }
    await expectTrueTotals(event);
  });
});
