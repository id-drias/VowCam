import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addToQueue, finishRaw, getFiles, getSession, listQueue, patchItem, queueDb, saveSession, storeNewKey, type QueuedItem } from '@/client/queue/db';
import { isOnHold, retryDelay, syncQueue } from '@/client/queue/sync';

const EVENT = 'event-1';

/** A pretend server that remembers bookings, with a switch for the network. */
function fakeServer() {
  const server = {
    online: true,
    requests: [] as string[],
    joins: [] as { capturedAt?: string; key?: string }[],
    /** A token this server no longer recognises. */
    forgotten: null as null | string,
    bookings: new Map<string, { mediaId: string; done: boolean }>(),
    files: new Map<string, number>(),
    shotsUsed: 0,
    inFlight: 0,
    maxInFlight: 0,
    refuse: null as null | ((path: string) => { status: number; error: string; headers?: Record<string, string> } | null),
    dropAfter: null as null | string,
  };
  const reply = (body: unknown, status = 200, headers = {}) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const path = String(input);
    if (!server.online) throw new TypeError('Failed to fetch');
    server.requests.push(`${init.method} ${path.replace(/[0-9a-f-]{36}/g, ':id')}`);
    server.inFlight++;
    server.maxInFlight = Math.max(server.maxInFlight, server.inFlight);
    await new Promise((resolve) => setTimeout(resolve, 2));
    server.inFlight--;
    const refusal = server.refuse?.(path);
    if (refusal) return reply({ error: refusal.error }, refusal.status, refusal.headers);
    if (server.forgotten && new Headers(init.headers).get('authorization') === `Bearer ${server.forgotten}`) {
      return reply({ error: 'session_required' }, 401);
    }

    if (path.endsWith('/join')) {
      server.joins.push(JSON.parse(String(init.body)) as { capturedAt?: string });
      return reply({ token: 'fresh-token', guest: { shotsUsed: 0 } });
    }
    if (path.endsWith('/uploads')) {
      const body = JSON.parse(String(init.body)) as { clientId: string };
      let booking = server.bookings.get(body.clientId);
      if (!booking) {
        booking = { mediaId: randomUUID(), done: false };
        server.bookings.set(body.clientId, booking);
        server.shotsUsed++;
      }
      const target = (name: string) => ({ url: `https://bucket/${body.clientId}/${name}`, method: 'PUT', headers: {} });
      return reply({
        ...booking,
        shotsUsed: server.shotsUsed,
        targets: booking.done ? null : { original: target('original'), thumbnail: target('thumbnail'), clean: null },
      });
    }
    if (path.startsWith('https://bucket/')) {
      server.files.set(path, (init.body as ArrayBuffer).byteLength);
      if (server.dropAfter && path.includes(server.dropAfter)) {
        server.online = false;
        throw new TypeError('connection lost');
      }
      return new Response(null, { status: 200 });
    }
    if (path.endsWith('/complete')) {
      const mediaId = path.split('/').at(-2);
      for (const booking of server.bookings.values()) if (booking.mediaId === mediaId) booking.done = true;
      return reply({ mediaId });
    }
    return reply({ error: 'not_found' }, 404);
  });
  return server;
}

async function shoot(overrides: Partial<QueuedItem> = {}): Promise<string> {
  const clientId = randomUUID();
  await addToQueue(
    {
      clientId, eventId: EVENT, slug: 'sarah-and-leo', kind: 'PHOTO', source: 'camera', mimeType: 'image/jpeg', sizeBytes: 100,
      width: 3, height: 4, durationMs: null, capturedAt: new Date().toISOString(), filename: null, reserved: false,
      state: 'waiting', reason: null, film: null, attempts: 0, nextAttemptAt: 0, createdAt: Date.now(), ...overrides,
    },
    { clientId, original: new ArrayBuffer(100), thumbnail: new ArrayBuffer(10), clean: null },
  );
  return clientId;
}

let server: ReturnType<typeof fakeServer>;

beforeEach(async () => {
  const db = await queueDb();
  await Promise.all([db.clear('items'), db.clear('files'), db.clear('sessions')]);
  await saveSession({ eventId: EVENT, slug: 'sarah-and-leo', token: 'token', key: 'K7M2PQ', displayName: 'Nora', shotsUsed: 0 });
  server = fakeServer();
});
afterEach(() => vi.unstubAllGlobals());

describe('the upload queue', () => {
  it('books, sends and confirms each shot, then forgets it', async () => {
    const clientId = await shoot();
    await syncQueue();
    expect(server.requests).toEqual([
      'POST /api/e/sarah-and-leo/uploads',
      'PUT https://bucket/:id/original',
      'PUT https://bucket/:id/thumbnail',
      'POST /api/e/sarah-and-leo/uploads/:id/complete',
    ]);
    expect(await listQueue()).toEqual([]);
    expect(await getFiles(clientId)).toBeUndefined();
    expect((await getSession(EVENT))?.shotsUsed).toBe(1);
  });

  it('keeps everything while offline and sends it all when the signal returns', async () => {
    server.online = false;
    const ids = [await shoot(), await shoot(), await shoot()];
    await syncQueue();
    const waiting = await listQueue();
    expect(waiting).toHaveLength(3);
    expect(waiting.some((item) => item.attempts === 1 && item.nextAttemptAt > Date.now())).toBe(true);
    expect((await getFiles(ids[0]!))?.original.byteLength).toBe(100);

    server.online = true;
    await syncQueue({ force: true });
    expect(await listQueue()).toEqual([]);
    expect(server.files.size).toBe(6);
  });

  it('does not use a second shot when the connection drops halfway', async () => {
    const clientId = await shoot();
    server.dropAfter = `${clientId}/original`;
    await syncQueue();
    expect((await listQueue())[0]).toMatchObject({ reserved: true, state: 'waiting' });

    server.dropAfter = null;
    server.online = true;
    await syncQueue({ force: true });
    expect(await listQueue()).toEqual([]);
    expect(server.shotsUsed).toBe(1);
  });

  it('respects the wait between tries unless told the signal is back', async () => {
    const clientId = await shoot({ createdAt: Date.now() - 1000 });
    await patchItem(clientId, { attempts: 3, nextAttemptAt: Date.now() + 60_000 });
    await syncQueue();
    expect(server.requests).toEqual([]);
    await syncQueue({ force: true });
    expect(await listQueue()).toEqual([]);
  });

  it('signs in on the first upload when the guest started shooting without signal', async () => {
    await saveSession({ eventId: EVENT, slug: 'sarah-and-leo', token: null, key: 'K7M2PQ', displayName: 'Nora', shotsUsed: 0 });
    await shoot();
    await syncQueue();
    expect(server.requests[0]).toBe('POST /api/e/sarah-and-leo/join');
    expect((await getSession(EVENT))?.token).toBe('fresh-token');
    expect(await listQueue()).toEqual([]);
  });

  it('takes one place at the event, however many photos were waiting to sign in', async () => {
    await saveSession({ eventId: EVENT, slug: 'sarah-and-leo', token: null, key: 'K7M2PQ', displayName: 'Nora', shotsUsed: 0 });
    await Promise.all(Array.from({ length: 5 }, () => shoot()));
    await syncQueue();
    expect(await listQueue()).toEqual([]);
    expect(server.joins).toHaveLength(1);
  });

  it('takes one new place when the server forgot the phone while photos were on their way', async () => {
    server.forgotten = 'token';
    await Promise.all(Array.from({ length: 5 }, () => shoot()));
    await syncQueue();
    await syncQueue({ force: true });
    expect(await listQueue()).toEqual([]);
    expect(server.joins).toHaveLength(1);
  });

  it('says when its first photo was taken, so it can still sign in after the camera closed', async () => {
    await saveSession({ eventId: EVENT, slug: 'sarah-and-leo', token: null, key: 'K7M2PQ', displayName: 'Nora', shotsUsed: 0 });
    await shoot({ capturedAt: '2027-06-12T21:30:00.000Z' });
    await shoot({ capturedAt: '2027-06-12T20:15:00.000Z' });
    await shoot({ capturedAt: '2027-06-12T18:00:00.000Z', state: 'rejected' });
    await shoot({ capturedAt: '2027-06-12T17:00:00.000Z', eventId: 'event-2', state: 'rejected' });
    await syncQueue();
    expect(server.joins).toMatchObject([{ capturedAt: '2027-06-12T20:15:00.000Z' }]);
  });

  it('keeps a refused photo on the phone with the reason', async () => {
    const clientId = await shoot();
    server.refuse = (path) => (path.endsWith('/uploads') ? { status: 403, error: 'shot_limit' } : null);
    await syncQueue();
    expect(await listQueue()).toMatchObject([{ clientId, state: 'rejected', reason: 'shot_limit' }]);
    expect(await getFiles(clientId)).toBeDefined();
    server.requests.length = 0;
    await syncQueue({ force: true });
    expect(server.requests).toEqual([]);
  });

  it('holds photos while the free album is full and sends them once the host has upgraded', async () => {
    const ids = [await shoot({ createdAt: Date.now() - 1000 }), await shoot({ createdAt: Date.now() - 1000 })];
    server.refuse = (path) => (path.endsWith('/uploads') ? { status: 403, error: 'roll_full' } : null);
    // A party's worth of tries must not wear the photos out.
    for (let i = 0; i < 12; i++) await syncQueue({ force: true });
    const held = await listQueue();
    expect(held.map((item) => item.clientId).sort()).toEqual([...ids].sort());
    for (const item of held) {
      expect(item).toMatchObject({ state: 'waiting', reason: 'roll_full' });
      expect(isOnHold(item)).toBe(true);
      expect(item.nextAttemptAt - Date.now()).toBeGreaterThan(4 * 60_000);
    }

    // Without a reason to look again, the server is left alone.
    server.requests.length = 0;
    await syncQueue();
    expect(server.requests).toEqual([]);

    server.refuse = null;
    await syncQueue({ force: true });
    expect(await listQueue()).toEqual([]);
    expect([...server.bookings.keys()].sort()).toEqual([...ids].sort());
  });

  it('holds photos of a guest there was no place for, and joins once there is', async () => {
    await saveSession({ eventId: EVENT, slug: 'sarah-and-leo', token: null, key: 'K7M2PQ', displayName: 'Nora', shotsUsed: 0 });
    await shoot();
    server.refuse = (path) => (path.endsWith('/join') ? { status: 403, error: 'event_full' } : null);
    await syncQueue();
    expect(await listQueue()).toMatchObject([{ state: 'waiting', reason: 'event_full' }]);

    server.refuse = null;
    await syncQueue({ force: true });
    expect(await listQueue()).toEqual([]);
    expect((await getSession(EVENT))?.token).toBe('fresh-token');
  });

  it.each(['storage_full', 'guest_full'])('holds photos while there is no storage left (%s)', async (error) => {
    await shoot();
    server.refuse = (path) => (path.endsWith('/uploads') ? { status: 403, error } : null);
    for (let i = 0; i < 12; i++) await syncQueue({ force: true });
    expect((await listQueue()).map(isOnHold)).toEqual([true]);
    server.refuse = null;
    await syncQueue({ force: true });
    expect(await listQueue()).toEqual([]);
  });

  it('gives up on a clip that is too long, and keeps it on the phone', async () => {
    const clientId = await shoot({ kind: 'VIDEO' });
    server.refuse = (path) => (path.endsWith('/complete') ? { status: 422, error: 'too_long' } : null);
    await syncQueue();
    expect(await listQueue()).toMatchObject([{ state: 'rejected', reason: 'too_long' }]);
    expect(await getFiles(clientId)).toBeDefined();
  });

  it('holds photos when the hosts change the guest code, and sends them once the new one is scanned', async () => {
    // One had been booked already. That booking went with the old code.
    await shoot({ reserved: true });
    await shoot();
    server.refuse = () => ({ status: 403, error: 'code_required' });
    for (let i = 0; i < 12; i++) await syncQueue({ force: true });
    const held = await listQueue();
    expect(held).toHaveLength(2);
    for (const item of held) expect([isOnHold(item), item.reason]).toEqual([true, 'code_required']);

    // Scanning the new code opens the page, which stores it. The server has forgotten the old token.
    server.refuse = null;
    server.forgotten = 'token';
    await storeNewKey(EVENT, 'NEWC0D');
    expect((await listQueue()).map(isOnHold)).toEqual([false, false]);
    await syncQueue();
    expect(await listQueue()).toEqual([]);
    expect(server.joins).toMatchObject([{ key: 'NEWC0D' }]);
  });

  it('does not give up on a photo that waited hours for signal because the phone has to join again', async () => {
    const clientId = await shoot();
    server.online = false;
    for (let i = 0; i < 20; i++) await syncQueue({ force: true });
    expect((await listQueue())[0]!.attempts).toBe(20);
    server.online = true;
    server.forgotten = 'token';
    await syncQueue({ force: true });
    expect(await listQueue()).toEqual([]);
    expect([...server.bookings.keys()]).toEqual([clientId]);
  });

  it('counts no shot twice when the server forgets its bookings', async () => {
    const used = async () => (await getSession(EVENT))!.shotsUsed + (await listQueue()).filter((item) => !item.reserved).length;
    await Promise.all(Array.from({ length: 3 }, () => shoot()));
    server.refuse = (path) => (path.startsWith('https://bucket/') ? { status: 403, error: 'no' } : null);
    await syncQueue();
    expect((await listQueue()).every((item) => item.reserved)).toBe(true);
    expect(await used()).toBe(3);

    server.refuse = () => ({ status: 403, error: 'code_required' });
    await syncQueue({ force: true });
    expect((await listQueue()).some((item) => item.reserved)).toBe(false);
    expect(await used()).toBe(3);
  });

  it('waits as long as the server asks when it is busy', async () => {
    await shoot();
    server.refuse = () => ({ status: 429, error: 'too_many_requests', headers: { 'Retry-After': '30' } });
    await syncQueue();
    const [item] = await listQueue();
    expect(item!.state).toBe('waiting');
    expect(item!.nextAttemptAt - Date.now()).toBeGreaterThan(25_000);
  });

  it('joins again if the server no longer knows the phone', async () => {
    await shoot();
    server.refuse = (path) => (path.endsWith('/uploads') ? { status: 401, error: 'session_required' } : null);
    await syncQueue();
    server.refuse = null;
    await syncQueue({ force: true });
    expect(server.requests).toContain('POST /api/e/sarah-and-leo/join');
    expect(await listQueue()).toEqual([]);
  });

  it('sends a batch two at a time, once each, even when asked to start several times', async () => {
    await Promise.all(Array.from({ length: 9 }, () => shoot()));
    await Promise.all([syncQueue(), syncQueue({ force: true }), syncQueue()]);
    expect(await listQueue()).toEqual([]);
    expect(server.shotsUsed).toBe(9);
    expect(server.maxInFlight).toBe(2);
    expect(server.requests.filter((request) => request.endsWith('/original'))).toHaveLength(9);
  });

  it('treats a hotel Wi-Fi login page as no connection', async () => {
    await shoot();
    vi.stubGlobal('fetch', async () => new Response('<html>Welcome to the hotel</html>', { status: 200 }));
    await syncQueue();
    expect(await listQueue()).toMatchObject([{ state: 'waiting', attempts: 1 }]);
  });

  it('holds a raw shot back until it is developed, and keeps the raw frame only when asked', async () => {
    const film = { look: 'golden' as const, stamp: null, seed: 1 };
    const plain = await shoot({ state: 'raw', film: { ...film, keepClean: false } });
    const both = await shoot({ state: 'raw', film: { ...film, keepClean: true } });
    await syncQueue({ force: true });
    expect(server.requests).toEqual([]);

    server.online = false;
    for (const id of [plain, both]) await finishRaw(id, { image: new ArrayBuffer(70), thumbnail: new ArrayBuffer(7) });
    expect(await listQueue()).toMatchObject([
      { state: 'waiting', film: null, sizeBytes: 70 },
      { state: 'waiting', film: null, sizeBytes: 70 },
    ]);
    expect((await getFiles(plain))?.clean).toBeNull();
    expect((await getFiles(both))?.clean?.byteLength).toBe(100);

    // A late second finish must not overwrite what is already on its way.
    await finishRaw(plain, { image: new ArrayBuffer(1), thumbnail: null });
    expect((await getFiles(plain))?.original.byteLength).toBe(70);
  });

  it('backs off up to a minute', () => {
    expect([1, 2, 3, 10].map(retryDelay)).toEqual([2000, 4000, 8000, 60_000]);
  });
});
