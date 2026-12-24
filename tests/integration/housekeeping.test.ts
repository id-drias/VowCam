import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as runCleanup } from '@/app/api/cron/cleanup/route';
import { GET as card } from '@/app/api/e/[slug]/card/route';
import { GET as manifest } from '@/app/e/[slug]/manifest.webmanifest/route';
import { cleanUp } from '@/server/cleanup';
import { getDb } from '@/server/db';
import { guestSessions, mediaItems, rateLimits, sessions, type EventRow } from '@/server/db/schema';
import { resetConfig } from '@/server/env';
import { rateLimit } from '@/server/rate-limit';
import { getStorage } from '@/server/storage';
import { createHost, readEvent, seedEvent, withTestApp } from '../helpers/app';
import { joinAs, phone } from '../helpers/guest';

withTestApp();

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

describe('the daily clean-up', () => {
  it('gives back shots whose photo never arrived, but waits two weeks first', async () => {
    const event = await seedEvent();
    const { body } = await joinAs(event);
    const guest = phone(event, body.token);
    await guest.shoot();
    const lost = await guest.reserve();
    const recent = await guest.reserve();
    // The file made it to storage, but the phone died before it could say so.
    await guest.send(lost.body.targets!.original.url, lost.bytes);

    const db = await getDb();
    await db.update(mediaItems).set({ createdAt: daysAgo(15) }).where(eq(mediaItems.id, lost.body.mediaId));
    await db.update(mediaItems).set({ createdAt: daysAgo(13) }).where(eq(mediaItems.id, recent.body.mediaId));
    const [row] = await db.select().from(mediaItems).where(eq(mediaItems.id, lost.body.mediaId));

    expect(await cleanUp()).toEqual({ abandonedUploads: 1 });
    const left = await db.select().from(mediaItems).where(eq(mediaItems.eventId, event.id));
    expect(left.map((item) => item.status).sort()).toEqual(['pending', 'ready']);
    expect((await readEvent(event.id)).mediaCount).toBe(2);
    expect((await db.select().from(guestSessions).where(eq(guestSessions.eventId, event.id)))[0]!.shotsUsed).toBe(2);
    expect(await getStorage().head(row!.storageKey)).toBeNull();
    expect(await cleanUp()).toEqual({ abandonedUploads: 0 });
  });

  it('ends sessions that have run out and leaves the others', async () => {
    const host = await createHost();
    const db = await getDb();
    const session = (expiresAt: Date) => ({ id: randomUUID(), token: randomUUID(), userId: host.id, expiresAt });
    const [old, current] = [session(daysAgo(1)), session(daysAgo(-5))];
    await db.insert(sessions).values([old, current]);
    await cleanUp();
    expect((await db.select().from(sessions).where(eq(sessions.userId, host.id))).map((row) => row.id)).toEqual([current.id]);
  });

  describe('over HTTP', () => {
    const call = (authorization?: string) =>
      runCleanup(new Request('http://localhost:3000/api/cron/cleanup', { headers: authorization ? { authorization } : {} }));

    afterEach(() => {
      vi.unstubAllEnvs();
      resetConfig();
    });

    it('only answers to the scheduler', async () => {
      expect((await call('Bearer ')).status).toBe(503);
      vi.stubEnv('CRON_SECRET', 'night-shift');
      resetConfig();
      for (const wrong of [undefined, 'Bearer', 'Bearer night', 'night-shift']) expect((await call(wrong)).status).toBe(401);
      expect((await call('Bearer night-shift')).status).toBe(200);
    });
  });
});

it('never writes an address or an email into the rate limit table', async () => {
  await rateLimit('sign-in:nora@example.com', 5, 60);
  await rateLimit('code:event:203.0.113.7', 5, 60);
  const keys = (await (await getDb()).select().from(rateLimits)).map((row) => row.key).join(' ');
  expect(keys).not.toMatch(/nora|example|203|code/);
  expect((await rateLimit('code:event:203.0.113.7', 1, 60)).allowed).toBe(false);
});

describe('a link shared in a chat', () => {
  type SlugHandler = (request: Request, context: { params: Promise<{ slug: string }> }) => Promise<Response>;
  const ask = (handler: SlugHandler, event: EventRow, key: string) =>
    handler(new Request(`http://localhost:3000/x?k=${key}`), { params: Promise.resolve({ slug: event.slug }) });

  it('shows the hosts’ names only to people who have the code', async () => {
    const event = await seedEvent({ title: 'Nora & Sami', accentColor: '#d93a24' });
    const other = await seedEvent({ title: 'Someone Else', accentColor: '#1a7d44' });
    const read = async (response: Response) => Buffer.from(await response.arrayBuffer());

    const named = await ask(card, event, event.joinCode);
    expect(named.headers.get('content-type')).toBe('image/png');
    const picture = await read(named);
    expect(await sharp(picture).metadata()).toMatchObject({ width: 1200, height: 630, format: 'png' });

    const guessed = await read(await ask(card, event, 'WRONG1'));
    expect(guessed.equals(picture)).toBe(false);
    // A wrong code gets the same plain camera whatever the event is, or whether it exists at all.
    expect(guessed.equals(await read(await ask(card, other, 'WRONG1')))).toBe(true);
    expect(guessed.equals(await read(await ask(card, { ...event, slug: 'nothing-here' }, 'WRONG1')))).toBe(true);
  });

  it('can live on the home screen and opens the same event', async () => {
    const event = await seedEvent({ title: 'Nora & Sami' });
    const body = (await (await ask(manifest, event, event.joinCode)).json()) as { name: string; start_url: string; scope: string };
    expect(body).toMatchObject({ name: 'Nora & Sami', start_url: `/e/${event.slug}?k=${event.joinCode}`, scope: `/e/${event.slug}` });
    expect((await ask(manifest, event, 'WRONG1')).status).toBe(404);
  });
});
