import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { getDb } from '@/server/db';
import { events, guestSessions, mediaItems } from '@/server/db/schema';
import { setEventActive } from '@/server/events/mutations';
import { getStorage } from '@/server/storage';
import { readEvent, seedEvent, withTestApp } from '../helpers/app';
import { jpeg, joinAs, phone } from '../helpers/guest';

withTestApp();

const readItem = async (id: string) => {
  const db = await getDb();
  return (await db.select().from(mediaItems).where(eq(mediaItems.id, id)))[0];
};

describe('joining', () => {
  it('needs the code from the sign, unless the host turned that off', async () => {
    const event = await seedEvent();
    expect((await joinAs(event, {})).body.error).toBe('code_required');
    expect((await joinAs(event, { key: 'WRONG1' })).body.error).toBe('code_required');
    expect((await joinAs(event, { key: 'k7m-2pq', displayName: 'Nora' })).body.guest.displayName).toBe('Nora');
    const open = await seedEvent({ requireJoinCode: false });
    expect((await joinAs(open, {})).response.status).toBe(200);
  });

  it('keeps the same roll when a phone comes back', async () => {
    const event = await seedEvent();
    const first = await joinAs(event);
    await phone(event, first.body.token).shoot();
    const again = await joinAs(event, { token: first.body.token, displayName: 'Nora' });
    expect(again.body.guest).toMatchObject({ id: first.body.guest.id, shotsUsed: 1, displayName: 'Nora' });
    expect((await readEvent(event.id)).guestCount).toBe(1);
  });

  it('gives no place to a phone that only shows a token nobody knows', async () => {
    const event = await seedEvent();
    expect((await joinAs(event, { token: 'made.up.token' })).body.error).toBe('code_required');
    expect((await readEvent(event.id)).guestCount).toBe(0);
  });

  it('never lets a rush overshoot the guest limit', async () => {
    const event = await seedEvent({ tier: 'free' });
    const phones = await Promise.all(Array.from({ length: 14 }, () => joinAs(event)));
    const results = await Promise.all(phones.map(({ body }) => phone(event, body.token).shoot()));
    expect(results.filter((result) => result.status === 200)).toHaveLength(10);
    expect(results.filter((result) => result.body.error === 'event_full')).toHaveLength(4);
    expect((await readEvent(event.id)).guestCount).toBe(10);
  });

  it('sets a cookie scripts cannot read', async () => {
    const cookie = (await joinAs(await seedEvent())).response.headers.get('set-cookie');
    expect(cookie).toMatch(/HttpOnly; SameSite=Lax/);
  });
});

describe('taking photos', () => {
  it('goes from booking to a visible photo with a server-made thumbnail', async () => {
    const event = await seedEvent();
    const { body } = await joinAs(event);
    const result = await phone(event, body.token).shoot();
    expect(result.status).toBe(200);
    const item = await readItem(result.mediaId!);
    expect(item).toMatchObject({ status: 'ready', type: 'PHOTO', isApproved: true });
    expect(await getStorage().head(item!.thumbnailKey!)).not.toBeNull();
    expect((await readEvent(event.id)).mediaCount).toBe(1);
  });

  it('never uses a second shot for the same photo, however often it is retried', async () => {
    const event = await seedEvent({ shotLimitPerGuest: 10 });
    const { body } = await joinAs(event);
    const guest = phone(event, body.token);
    const clientId = randomUUID();
    const bytes = await jpeg();

    const bookings = await Promise.all([1, 2, 3, 4].map(() => guest.reserve({ clientId, bytes })));
    expect(new Set(bookings.map((booking) => booking.body.mediaId)).size).toBe(1);
    expect(bookings.at(-1)!.body.shotsUsed).toBe(1);

    await guest.shoot({ clientId, bytes });
    const late = await guest.reserve({ clientId, bytes });
    expect(late.body).toMatchObject({ done: true, targets: null, shotsUsed: 1 });
  });

  it('stops exactly at the shot limit, even with everything sent at once', async () => {
    const event = await seedEvent({ shotLimitPerGuest: 5 });
    const { body } = await joinAs(event);
    const guest = phone(event, body.token);
    const bookings = await Promise.all(Array.from({ length: 12 }, () => guest.reserve()));
    expect(bookings.filter((booking) => booking.status === 200)).toHaveLength(5);
    expect(bookings.filter((booking) => booking.body.error === 'shot_limit')).toHaveLength(7);
  });

  it('stops the free album at 25 photos across all guests', async () => {
    const event = await seedEvent({ tier: 'free', shotLimitPerGuest: null });
    const phones = await Promise.all([joinAs(event), joinAs(event)]);
    const bookings = await Promise.all(phones.flatMap(({ body }) => Array.from({ length: 15 }, () => phone(event, body.token).reserve())));
    expect(bookings.filter((booking) => booking.status === 200)).toHaveLength(25);
    expect(bookings.filter((booking) => booking.body.error === 'roll_full')).toHaveLength(5);
    const db = await getDb();
    const guests = await db.select().from(guestSessions).where(eq(guestSessions.eventId, event.id));
    expect(guests.reduce((sum, guest) => sum + guest.shotsUsed, 0)).toBe(25);
  });

  it('takes a photo it refused for a full free album once the event has a pass', async () => {
    const event = await seedEvent({ tier: 'free', mediaCount: 25 });
    const { body } = await joinAs(event);
    const guest = phone(event, body.token);
    const clientId = randomUUID();
    expect((await guest.shoot({ clientId })).body.error).toBe('roll_full');

    await (await getDb()).update(events).set({ tier: 'standard' }).where(eq(events.id, event.id));
    const { status, mediaId } = await guest.shoot({ clientId });
    expect(status).toBe(200);
    expect(await readItem(mediaId!)).toMatchObject({ clientId, status: 'ready' });
  });

  it('waits for approval when the host asked for it', async () => {
    const event = await seedEvent({ requireModeration: true });
    const { body } = await joinAs(event);
    const result = await phone(event, body.token).shoot();
    expect(await readItem(result.mediaId!)).toMatchObject({ status: 'ready', isApproved: false });
  });
});

describe('what is refused', () => {
  it('a photo that never arrived, and then accepts it once it does', async () => {
    const event = await seedEvent();
    const { body } = await joinAs(event);
    const guest = phone(event, body.token);
    const booking = await guest.reserve();
    expect((await guest.complete(booking.body.mediaId)).body.error).toBe('missing_file');
    await guest.send(booking.body.targets!.original.url, booking.bytes);
    expect((await guest.complete(booking.body.mediaId)).status).toBe(200);
  });

  it('a web page pretending to be a photo, and gives the shot back', async () => {
    const event = await seedEvent();
    const { body } = await joinAs(event);
    const guest = phone(event, body.token);
    const result = await guest.shoot({ bytes: Buffer.from('<!doctype html><script>alert(1)</script>') });
    expect(result.body.error).toBe('bad_file');
    expect(await readItem(result.mediaId!)).toBeUndefined();
    expect((await joinAs(event, { token: body.token })).body.guest.shotsUsed).toBe(0);
    expect((await readEvent(event.id)).mediaCount).toBe(0);
  });

  it('camera roll uploads and video on a disposable event', async () => {
    const event = await seedEvent({ tier: 'pro' });
    const { body } = await joinAs(event);
    const guest = phone(event, body.token);
    expect((await guest.reserve({ source: 'upload' })).body.error).toBe('not_allowed');
    expect((await guest.reserve({ kind: 'VIDEO', mimeType: 'video/mp4' })).body.error).toBe('not_allowed');
    expect((await guest.reserve({ mimeType: 'image/svg+xml' })).body.error).toBe('bad_file');
  });

  it('blocked phones, strangers, and somebody else’s booking', async () => {
    const event = await seedEvent();
    const [anna, ben] = await Promise.all([joinAs(event), joinAs(event)]);
    const booking = await phone(event, anna.body.token).reserve();
    expect((await phone(event, ben.body.token).complete(booking.body.mediaId)).body.error).toBe('missing_file');
    expect(await readItem(booking.body.mediaId)).toMatchObject({ status: 'pending', guestSessionId: anna.body.guest.id });
    expect((await phone(event, 'not.a.token').reserve()).body.error).toBe('code_required');

    const db = await getDb();
    await db.update(guestSessions).set({ isBlocked: true }).where(eq(guestSessions.id, anna.body.guest.id));
    expect((await phone(event, anna.body.token).reserve()).body.error).toBe('blocked');
  });
});

describe('after the camera closes', () => {
  it('still takes photos shot before closing from phones that were offline', async () => {
    const event = await seedEvent();
    const { body } = await joinAs(event);
    const guest = phone(event, body.token);
    const before = new Date(Date.now() - 60_000).toISOString();
    await setEventActive(event.id, false);
    expect((await guest.shoot({ capturedAt: before })).status).toBe(200);
    expect((await guest.reserve({ capturedAt: new Date(Date.now() + 1000).toISOString() })).body.error).toBe('paused');
    expect((await joinAs(event)).body.error).toBe('paused');

    await setEventActive(event.id, true);
    expect((await guest.reserve()).status).toBe(200);
  });

  it('lets in a phone that was offline all evening, but only for photos shot before closing', async () => {
    const event = await seedEvent();
    const before = new Date(Date.now() - 60_000).toISOString();
    await setEventActive(event.id, false);
    const after = new Date(Date.now() + 1000).toISOString();

    expect((await joinAs(event, { key: event.joinCode, capturedAt: after })).body.error).toBe('paused');
    expect((await joinAs(event, { key: 'WRONG1', capturedAt: before })).body.error).toBe('code_required');
    const { response, body } = await joinAs(event, { key: event.joinCode, capturedAt: before });
    expect(response.status).toBe(200);
    const guest = phone(event, body.token);
    expect((await guest.shoot({ capturedAt: before })).status).toBe(200);
    expect((await guest.reserve({ capturedAt: after })).body.error).toBe('paused');
  });

  it('is not put off by an old picture waiting beside the evening’s photos', async () => {
    const event = await seedEvent();
    await setEventActive(event.id, false);
    const childhood = '1998-07-04T12:00:00.000Z';
    expect((await joinAs(event, { key: event.joinCode, capturedAt: childhood })).response.status).toBe(200);
  });

  it('stops letting phones in two weeks after closing', async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const event = await seedEvent({ isActive: false, closedAt: daysAgo(15) });
    expect((await joinAs(event, { key: event.joinCode, capturedAt: daysAgo(16).toISOString() })).body.error).toBe('paused');
  });

  it('keeps to the guest limit for late phones too', async () => {
    const event = await seedEvent({ tier: 'free', guestCount: 10, isActive: false, closedAt: new Date() });
    const before = new Date(Date.now() - 60_000).toISOString();
    expect((await joinAs(event, { key: event.joinCode, capturedAt: before })).body.error).toBe('event_full');
  });
});
