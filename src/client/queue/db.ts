import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { DevelopOptions } from '@/client/film/develop';
import { usesShot } from '@/lib/event-rules';
import type { MediaKind, MediaSource } from '@/lib/media-rules';

/** One shot or file waiting on the phone. The bytes live in a separate store so lists stay light. */
export interface QueuedItem {
  clientId: string;
  eventId: string;
  slug: string;
  kind: MediaKind;
  source: MediaSource;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  capturedAt: string;
  filename: string | null;
  /** True once the server has booked the shot, so it is not counted twice. */
  reserved: boolean;
  /** "raw" is a shot that is safe on the phone but not developed yet. */
  state: 'raw' | 'waiting' | 'rejected';
  /** Error code from the server when it refused this item, for good or until the hosts make room or the guest has the new code. */
  reason: string | null;
  /** How to finish a raw shot, kept with it so a closed tab can pick up where it left off. */
  film: (DevelopOptions & { keepClean: boolean }) | null;
  /** Tries of any kind, for the pause before the next one. */
  attempts: number;
  /** Times the server said no without a reason we know. Being offline does not count. */
  refusals?: number;
  nextAttemptAt: number;
  createdAt: number;
}

/** Raw buffers rather than Blobs: older Safari loses Blobs stored in IndexedDB. */
export interface QueuedFiles {
  clientId: string;
  original: ArrayBuffer;
  thumbnail: ArrayBuffer | null;
  clean: ArrayBuffer | null;
}

export interface StoredSession {
  eventId: string;
  slug: string;
  /** null while the phone has not reached the server yet. */
  token: string | null;
  key: string | null;
  displayName: string | null;
  shotsUsed: number;
}

interface Schema extends DBSchema {
  items: { key: string; value: QueuedItem; indexes: { event: string } };
  files: { key: string; value: QueuedFiles };
  sessions: { key: string; value: StoredSession };
}

let connection: Promise<IDBPDatabase<Schema>> | undefined;

export function queueDb(): Promise<IDBPDatabase<Schema>> {
  connection ??= openDB<Schema>('disposable-camera', 1, {
    upgrade(db) {
      db.createObjectStore('items', { keyPath: 'clientId' }).createIndex('event', 'eventId');
      db.createObjectStore('files', { keyPath: 'clientId' });
      db.createObjectStore('sessions', { keyPath: 'eventId' });
    },
    terminated() {
      connection = undefined;
    },
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

/** Writes the picture and its details together: either both are safe or neither is. */
export async function addToQueue(item: QueuedItem, files: QueuedFiles): Promise<void> {
  const db = await queueDb();
  const tx = db.transaction(['items', 'files'], 'readwrite', { durability: 'strict' });
  await Promise.all([tx.objectStore('files').add(files), tx.objectStore('items').add(item), tx.done]);
}

/** Swaps the raw frame for the finished print and lets it go out. The raw frame stays along when the hosts want it. */
export async function finishRaw(clientId: string, print: { image: ArrayBuffer; thumbnail: ArrayBuffer | null }): Promise<void> {
  const db = await queueDb();
  const tx = db.transaction(['items', 'files'], 'readwrite');
  const [item, files] = await Promise.all([tx.objectStore('items').get(clientId), tx.objectStore('files').get(clientId)]);
  if (item?.state === 'raw' && files) {
    const clean = item.film?.keepClean && item.film.look !== 'clean' ? files.original : null;
    await Promise.all([
      tx.objectStore('files').put({ clientId, original: print.image, thumbnail: print.thumbnail, clean }),
      tx.objectStore('items').put({ ...item, state: 'waiting', film: null, sizeBytes: print.image.byteLength }),
    ]);
  }
  await tx.done;
}

export async function listQueue(eventId?: string): Promise<QueuedItem[]> {
  const db = await queueDb();
  const items = eventId ? await db.getAllFromIndex('items', 'event', eventId) : await db.getAll('items');
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function getFiles(clientId: string): Promise<QueuedFiles | undefined> {
  return (await queueDb()).get('files', clientId);
}

export async function removeFromQueue(clientId: string): Promise<void> {
  const db = await queueDb();
  const tx = db.transaction(['items', 'files'], 'readwrite');
  await Promise.all([tx.objectStore('items').delete(clientId), tx.objectStore('files').delete(clientId), tx.done]);
}

export async function patchItem(clientId: string, patch: Partial<QueuedItem>): Promise<void> {
  const db = await queueDb();
  const tx = db.transaction('items', 'readwrite');
  const item = await tx.store.get(clientId);
  if (item) await tx.store.put({ ...item, ...patch });
  await tx.done;
}

/** The server booked a shot: move it from "counted on the phone" to "counted by the server" in one step. */
export async function markReserved(item: QueuedItem, shotsUsed: number): Promise<void> {
  const db = await queueDb();
  const tx = db.transaction(['items', 'sessions'], 'readwrite');
  const [current, session] = await Promise.all([
    tx.objectStore('items').get(item.clientId),
    tx.objectStore('sessions').get(item.eventId),
  ]);
  if (current) await tx.objectStore('items').put({ ...current, reserved: true });
  if (session) await tx.objectStore('sessions').put({ ...session, shotsUsed: Math.max(session.shotsUsed, shotsUsed) });
  await tx.done;
}

/**
 * The server has no booking for this item and no room for one, or not with the old code. If it was counted there, it no
 * longer is.
 */
export async function holdItem(item: QueuedItem, reason: string, nextAttemptAt: number): Promise<void> {
  const db = await queueDb();
  const tx = db.transaction(['items', 'sessions'], 'readwrite');
  const [current, session] = await Promise.all([
    tx.objectStore('items').get(item.clientId),
    tx.objectStore('sessions').get(item.eventId),
  ]);
  if (current) await tx.objectStore('items').put({ ...current, reason, nextAttemptAt, reserved: false });
  if (current?.reserved && session && usesShot(current.kind)) {
    await tx.objectStore('sessions').put({ ...session, shotsUsed: Math.max(0, session.shotsUsed - 1) });
  }
  await tx.done;
}

/**
 * The server no longer knows this phone, so nothing it had booked exists either: the next upload joins again, from zero.
 * A token that arrived in the meantime is left alone.
 */
export async function forgetToken(eventId: string, token: string | null | undefined): Promise<void> {
  const db = await queueDb();
  const tx = db.transaction(['items', 'sessions'], 'readwrite');
  const session = await tx.objectStore('sessions').get(eventId);
  if (session?.token && session.token === token) {
    await tx.objectStore('sessions').put({ ...session, token: null, shotsUsed: 0 });
    for (const item of await tx.objectStore('items').index('event').getAll(eventId)) {
      if (item.reserved) await tx.objectStore('items').put({ ...item, reserved: false });
    }
  }
  await tx.done;
}

/** The guest scanned the code again. What was waiting for a new one goes out now. */
export async function storeNewKey(eventId: string, key: string): Promise<void> {
  const db = await queueDb();
  const tx = db.transaction(['items', 'sessions'], 'readwrite');
  const session = await tx.objectStore('sessions').get(eventId);
  if (session) await tx.objectStore('sessions').put({ ...session, key });
  for (const item of await tx.objectStore('items').index('event').getAll(eventId)) {
    if (item.reason === 'code_required') await tx.objectStore('items').put({ ...item, reason: null, nextAttemptAt: 0 });
  }
  await tx.done;
}

export async function getSession(eventId: string): Promise<StoredSession | undefined> {
  return (await queueDb()).get('sessions', eventId);
}

export async function saveSession(session: StoredSession): Promise<void> {
  await (await queueDb()).put('sessions', session);
}
