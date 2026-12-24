import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client } from 'pg';
import { afterAll, beforeAll } from 'vitest';
import { getDb, openDatabase, setDatabase, type DatabaseHandle } from '@/server/db';
import { events, users, type EventRow, type NewEventRow } from '@/server/db/schema';
import { setStorage } from '@/server/storage';
import { LocalStorage } from '@/server/storage/local';

/**
 * A throwaway database per test file: in memory by default, or on a real server
 * when TEST_DATABASE_URL is set, where requests truly run at the same time.
 */
async function openTestDatabase(): Promise<{ handle: DatabaseHandle; drop: () => Promise<void> }> {
  const server = process.env.TEST_DATABASE_URL;
  if (!server) return { handle: await openDatabase({ kind: 'embedded', dir: 'memory://' }), drop: async () => {} };

  const name = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = new Client({ connectionString: server });
  await admin.connect();
  await admin.query(`create database ${name}`);
  const url = new URL(server);
  url.pathname = `/${name}`;
  return {
    handle: await openDatabase({ kind: 'postgres', url: url.toString(), poolMax: 12 }),
    drop: async () => {
      await admin.query(`drop database ${name}`);
      await admin.end();
    },
  };
}

/** Gives a test file its own empty database and storage folder. */
export function withTestApp(): void {
  let handle: DatabaseHandle;
  let drop: () => Promise<void>;
  let folder: string;

  beforeAll(async () => {
    ({ handle, drop } = await openTestDatabase());
    await handle.migrate();
    setDatabase(handle);
    folder = await mkdtemp(path.join(tmpdir(), 'app-test-'));
    setStorage(new LocalStorage(folder, process.env.AUTH_SECRET!));
  });

  afterAll(async () => {
    setDatabase(undefined);
    setStorage(undefined);
    await handle.close();
    await drop();
    await rm(folder, { recursive: true, force: true });
  });
}

export async function createHost() {
  const id = randomUUID();
  const db = await getDb();
  const [host] = await db.insert(users).values({ id, name: 'Sarah', email: `${id}@example.com` }).returning();
  return host!;
}

export async function seedEvent(overrides: Partial<NewEventRow> = {}): Promise<EventRow> {
  const hostId = overrides.hostId ?? (await createHost()).id;
  const db = await getDb();
  const [event] = await db
    .insert(events)
    .values({
      slug: `event-${randomUUID().slice(0, 8)}`,
      joinCode: 'K7M2PQ',
      title: "Sarah & Leo's Wedding",
      eventDate: '2027-06-12',
      ...overrides,
      hostId,
    })
    .returning();
  return event!;
}

export async function readEvent(id: string): Promise<EventRow> {
  const db = await getDb();
  const event = await db.query.events.findFirst({ where: (table, { eq }) => eq(table.id, id) });
  if (!event) throw new Error('Event is gone');
  return event;
}
