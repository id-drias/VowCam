import { complete, join, putFile, RefusedError, reserve, UnreachableError, type Credentials } from '@/client/guest/api';
import { announce } from './channel';
import { getFiles, getSession, listQueue, markReserved, patchItem, removeFromQueue, saveSession, type QueuedFiles, type QueuedItem, type StoredSession } from './db';

/** Answers that will not change by asking again. Everything else is retried. */
const FINAL = new Set(['shot_limit', 'paused', 'blocked', 'not_allowed', 'bad_file', 'not_found', 'code_required']);

/** The event has no room, but the hosts can make some with a bigger pass. These wait for that, however long it takes. */
const NO_ROOM = new Set<string | null>(['roll_full', 'event_full']);
const LOOK_FOR_ROOM_MS = 5 * 60_000;

/** Refused for now. Once the server has booked the shot there is room for it, whatever was said before. */
export const isOnHold = (item: Pick<QueuedItem, 'state' | 'reason' | 'reserved'>): boolean =>
  item.state === 'waiting' && !item.reserved && NO_ROOM.has(item.reason);

const PARALLEL = 2;
const MAX_STRANGE_FAILURES = 10;

/** 2 s, 4 s, 8 s and so on, up to a minute. */
export function retryDelay(attempts: number): number {
  return Math.min(60_000, 1000 * 2 ** Math.min(attempts, 6));
}

let running: Promise<void> | null = null;

/**
 * Sends whatever is waiting. Safe to call from anywhere, any number of times:
 * one run at a time across tabs and the service worker, and the server ignores
 * repeats of the same shot.
 */
export function syncQueue(options: { force?: boolean } = {}): Promise<void> {
  running ??= exclusively(() => drain(options.force ?? false)).finally(() => {
    running = null;
  });
  return running;
}

async function exclusively(work: () => Promise<void>): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.locks) return work();
  await navigator.locks.request('upload-queue', { ifAvailable: true }, async (lock) => {
    if (lock) await work();
  });
}

async function drain(force: boolean): Promise<void> {
  const startedAt = Date.now();
  const tried = new Set<string>();
  let offline = false;

  const next = async (): Promise<QueuedItem | undefined> => {
    const items = await listQueue();
    const item = items.find(
      (candidate) =>
        candidate.state === 'waiting' &&
        !tried.has(candidate.clientId) &&
        (force || candidate.nextAttemptAt <= Date.now() || candidate.createdAt >= startedAt),
    );
    if (item) tried.add(item.clientId);
    return item;
  };

  // Claiming an item is a read followed by a synchronous add, so two runners never take the same one.
  let claim: Promise<QueuedItem | undefined> = Promise.resolve(undefined);
  const claimNext = () => (claim = claim.then(next, next));

  const runner = async () => {
    for (let item = await claimNext(); item && !offline; item = await claimNext()) {
      announce({ type: 'sending', clientId: item.clientId });
      try {
        await send(item);
        await removeFromQueue(item.clientId);
        announce({ type: 'sent', clientId: item.clientId, eventId: item.eventId });
      } catch (error) {
        offline ||= error instanceof UnreachableError;
        await postpone(item, error);
        announce({ type: 'idle', clientId: item.clientId });
      }
      announce({ type: 'changed' });
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, runner));
}

async function send(item: QueuedItem): Promise<void> {
  const files = await getFiles(item.clientId);
  if (!files) return; // Already sent and cleaned up by another tab.
  const credentials = await credentialsFor(item);
  try {
    await deliver(item, files, credentials);
  } catch (error) {
    // Drop the token and join again on the next try.
    if (error instanceof RefusedError && error.code === 'session_required') await forgetToken(item.eventId, credentials.token);
    throw error;
  }
}

async function deliver(item: QueuedItem, files: QueuedFiles, credentials: Credentials): Promise<void> {
  const booking = await reserve(
    item.slug,
    {
      clientId: item.clientId,
      kind: item.kind,
      source: item.source,
      mimeType: item.mimeType,
      sizeBytes: files.original.byteLength,
      thumbnailBytes: files.thumbnail?.byteLength ?? null,
      cleanBytes: files.clean?.byteLength ?? null,
      width: item.width,
      height: item.height,
      durationMs: item.durationMs,
      capturedAt: item.capturedAt,
      filename: item.filename,
    },
    credentials,
  );
  await markReserved(item, booking.shotsUsed);
  if (booking.done || !booking.targets) return;

  const { original, thumbnail, clean } = booking.targets;
  await putFile(original, files.original);
  // The small version is a nicety; the server can make one if this fails.
  if (thumbnail && files.thumbnail) await putFile(thumbnail, files.thumbnail).catch(ignoreRefusal);
  if (clean && files.clean) await putFile(clean, files.clean);
  await complete(item.slug, booking.mediaId, credentials);
}

/** The server no longer knows this phone. A token that arrived in the meantime is left alone. */
async function forgetToken(eventId: string, token: string | null | undefined): Promise<void> {
  const session = await getSession(eventId);
  if (session?.token && session.token === token) await saveSession({ ...session, token: null });
}

function ignoreRefusal(error: unknown): void {
  if (!(error instanceof RefusedError)) throw error;
}

/** A guest can start shooting before the phone has ever reached the server. The first upload signs them in. */
async function credentialsFor(item: QueuedItem): Promise<Credentials> {
  const session = await getSession(item.eventId);
  if (!session) return {};
  if (session.token) return { token: session.token, key: session.key };
  return joinOnce(session);
}

const joining = new Map<string, Promise<Credentials>>();

/** Uploads run side by side, but a phone takes only one place at the event: whoever comes second waits for the first. */
function joinOnce(session: StoredSession): Promise<Credentials> {
  const { eventId } = session;
  const current = joining.get(eventId) ?? joinNow(session).finally(() => joining.delete(eventId));
  joining.set(eventId, current);
  return current;
}

async function joinNow(session: StoredSession): Promise<Credentials> {
  // The other upload may have finished joining while this one was reading.
  const known = await getSession(session.eventId);
  if (known?.token) return { token: known.token, key: known.key };
  const joined = await join(session.slug, {
    displayName: session.displayName,
    key: session.key,
    capturedAt: await firstPhotoAt(session.eventId),
  });
  const latest = (await getSession(session.eventId)) ?? session;
  await saveSession({ ...latest, token: joined.token, shotsUsed: Math.max(latest.shotsUsed, joined.guest.shotsUsed) });
  return { token: joined.token, key: session.key };
}

/** Tells a closed event that this phone holds photos from before it closed. */
async function firstPhotoAt(eventId: string): Promise<string | null> {
  const times = (await listQueue(eventId)).filter((item) => item.state !== 'rejected').map((item) => item.capturedAt);
  return times.sort()[0] ?? null;
}

async function postpone(item: QueuedItem, error: unknown): Promise<void> {
  const attempts = item.attempts + 1;
  if (error instanceof RefusedError) {
    if (NO_ROOM.has(error.code)) {
      // Not counted as a failed attempt, or a long party would use them all up.
      await patchItem(item.clientId, { reason: error.code, nextAttemptAt: Date.now() + LOOK_FOR_ROOM_MS });
      return;
    }
    if (FINAL.has(error.code) || attempts >= MAX_STRANGE_FAILURES) {
      await patchItem(item.clientId, { state: 'rejected', reason: error.code, attempts });
      return;
    }
    const wait = error.retryAfterSeconds ? error.retryAfterSeconds * 1000 : retryDelay(attempts);
    await patchItem(item.clientId, { attempts, nextAttemptAt: Date.now() + wait });
    return;
  }
  if (!(error instanceof UnreachableError)) console.error('[queue]', error);
  await patchItem(item.clientId, { attempts, nextAttemptAt: Date.now() + retryDelay(attempts) });
}
