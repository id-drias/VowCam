import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb, openDatabase, setDatabase, type DatabaseHandle } from '@/server/db';
import { events, users } from '@/server/db/schema';
import { rateLimit } from '@/server/rate-limit';

let handle: DatabaseHandle;

beforeAll(async () => {
  handle = await openDatabase({ kind: 'embedded', dir: 'memory://' });
  await handle.migrate();
  setDatabase(handle);
});

afterAll(async () => {
  setDatabase(undefined);
  await handle.close();
});

describe('schema', () => {
  it('migrates from empty, and running migrations twice is harmless', async () => {
    await handle.migrate();
    const db = await getDb();
    await db.insert(users).values({ id: 'host', name: 'Sarah', email: 'sarah@example.com' });
    const [event] = await db
      .insert(events)
      .values({ hostId: 'host', slug: 'sarah-and-leo', joinCode: 'K7M2PQ', title: 'Sarah & Leo', eventDate: '2027-06-12' })
      .returning();
    expect(event).toMatchObject({ mode: 'disposable', tier: 'free', shotLimitPerGuest: 25, guestCount: 0, prompts: [] });
  });

  it('refuses a second event with the same link', async () => {
    const db = await getDb();
    const duplicate = db
      .insert(events)
      .values({ hostId: 'host', slug: 'sarah-and-leo', joinCode: 'AAAAAA', title: 'Other', eventDate: '2027-06-12' });
    await expect(duplicate).rejects.toThrow();
  });
});

describe('rate limits', () => {
  it('allow up to the limit, then say when to come back', async () => {
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await rateLimit('join:1.2.3.4', 3, 60));
    expect(results.map((result) => result.allowed)).toEqual([true, true, true, false]);
    expect(results[3]!.retryAfterSeconds).toBeGreaterThan(50);
  });

  it('start over when the window ends', async () => {
    await rateLimit('short', 1, 0.05);
    expect((await rateLimit('short', 1, 60)).allowed === false).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect((await rateLimit('short', 1, 60)).allowed).toBe(true);
  });
});
