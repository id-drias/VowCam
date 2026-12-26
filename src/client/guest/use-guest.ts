'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { addToQueue, finishRaw, forgetToken, getSession, listQueue, saveSession, storeNewKey, type QueuedItem, type StoredSession } from '@/client/queue/db';
import { announce, onQueueMessage } from '@/client/queue/channel';
import { developLeftovers } from '@/client/queue/leftovers';
import { isOnHold, syncQueue } from '@/client/queue/sync';
import { shotsLeft, usesShot } from '@/lib/event-rules';
import type { GuestEventView, GuestStateView } from '@/lib/guest-view';
import type { MediaKind, MediaSource } from '@/lib/media-rules';
import { fetchState, isShutOut, join, UnreachableError } from './api';

const RETRY_EVERY_MS = 15_000;

export interface NewMedia {
  kind: MediaKind;
  source: MediaSource;
  mimeType: string;
  original: ArrayBuffer;
  thumbnail: ArrayBuffer | null;
  /** Set for a raw camera frame that still has to be developed; see `finish`. */
  film?: QueuedItem['film'];
  width: number | null;
  height: number | null;
  durationMs?: number | null;
  capturedAt: Date;
  filename?: string | null;
}

export interface Guest {
  event: GuestEventView;
  session: StoredSession | null;
  accessKey: string | null;
  /** Server time minus phone time, for countdowns. */
  clockOffset: number;
  waiting: QueuedItem[];
  /** Refused, for good or until something changes: see `isOnHold`. */
  refused: QueuedItem[];
  sending: ReadonlySet<string>;
  /** Grows with every delivered file, so the gallery knows to look again. */
  sentCount: number;
  used: number;
  left: number | null;
  isBlocked: boolean;
  enter: (displayName: string) => Promise<void>;
  /** Stores a file on the phone and, unless it is still raw, starts sending it. */
  add: (media: NewMedia) => Promise<string>;
  /** Replaces a raw frame with its print and starts sending it. */
  finish: (clientId: string, print: { image: ArrayBuffer; thumbnail: ArrayBuffer | null }) => Promise<void>;
  refresh: () => Promise<void>;
}

/** Everything the guest screens share: who this phone is, what it has shot, and what is still waiting to be sent. */
export function useGuest(initial: GuestStateView, accessKey: string | null): Guest {
  const [state, setState] = useState(initial);
  const [session, setSession] = useState<StoredSession | null>(() =>
    initial.guest
      ? {
          eventId: initial.event.id,
          slug: initial.event.slug,
          token: null,
          key: accessKey,
          displayName: initial.guest.displayName,
          shotsUsed: initial.guest.shotsUsed,
        }
      : null,
  );
  const [clockOffset, setClockOffset] = useState(0);
  const [items, setItems] = useState<QueuedItem[]>([]);
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const [sentCount, setSentCount] = useState(0);
  const { event } = state;
  const { id: eventId, slug } = event;
  const router = useRouter();

  const readPhone = useCallback(async () => {
    const [queue, stored] = await Promise.all([listQueue(eventId), getSession(eventId)]);
    setItems(queue);
    if (stored) setSession(stored);
    return stored;
  }, [eventId]);

  const refresh = useCallback(async () => {
    const stored = await getSession(eventId).catch(() => undefined);
    try {
      const askedAt = Date.now();
      const next = await fetchState(slug, { token: stored?.token, key: accessKey });
      setState(next);
      // This phone stays in, but would invite others with the old code.
      if (next.accessKey !== accessKey) router.refresh();
      if (!next.guest && stored?.token) {
        await forgetToken(eventId, stored.token);
        await readPhone();
      }
      setClockOffset(new Date(next.serverTime).getTime() - (askedAt + Date.now()) / 2);
      const current = await getSession(eventId).catch(() => undefined);
      if (next.guest && current) {
        // An upload may have booked a shot while this answer was on its way. The newer count wins.
        const overtaken = current.shotsUsed !== stored?.shotsUsed;
        const shotsUsed = overtaken ? Math.max(current.shotsUsed, next.guest.shotsUsed) : next.guest.shotsUsed;
        const merged = { ...current, shotsUsed };
        await saveSession(merged);
        setSession(merged);
      }
    } catch (error) {
      // The hosts changed the code: the server's page asks for the new one. What is waiting stays on the phone.
      if (isShutOut(error)) router.refresh();
      // Offline: carry on with what the phone already knows.
      else if (!(error instanceof UnreachableError)) console.warn('[guest]', error);
    }
  }, [accessKey, eventId, readPhone, router, slug]);

  // Match the phone's memory with the server's on arrival, then keep the queue moving.
  useEffect(() => {
    let stopped = false;
    async function arrive() {
      const stored = await readPhone();
      if (stopped) return;
      // Scanned again after the hosts changed the code. Uploads on hold go out with the new one.
      if (stored && accessKey && stored.key !== accessKey) await storeNewKey(eventId, accessKey);
      if (!stored && initial.guest) {
        await saveSession({
          eventId,
          slug,
          token: null,
          key: accessKey,
          displayName: initial.guest.displayName,
          shotsUsed: initial.guest.shotsUsed,
        });
      }
      // The cookie went missing but the phone remembers its token: trade it in for a new cookie. Without the event's code,
      // so that a token the server has forgotten does not take a second place: the first upload joins again.
      if (stored?.token && !initial.guest) await join(slug, { token: stored.token }).catch(() => {});
      await refresh();
      await developLeftovers(eventId);
      void syncQueue({ force: true });
    }
    arrive().catch((error) => console.error('[guest]', error));
    return () => {
      stopped = true;
    };
  }, [accessKey, eventId, initial.guest, readPhone, refresh, slug]);

  useEffect(() => {
    const signalBack = () => void syncQueue({ force: true });
    const looking = () => {
      if (document.visibilityState !== 'visible') return;
      signalBack();
      void refresh();
    };
    const timer = setInterval(() => void syncQueue(), RETRY_EVERY_MS);
    window.addEventListener('online', signalBack);
    document.addEventListener('visibilitychange', looking);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', signalBack);
      document.removeEventListener('visibilitychange', looking);
    };
  }, [refresh]);

  useEffect(
    () =>
      onQueueMessage((message) => {
        if (message.type === 'sending') setSending((current) => new Set(current).add(message.clientId));
        if (message.type === 'idle' || message.type === 'sent') {
          setSending((current) => {
            const next = new Set(current);
            next.delete(message.clientId);
            return next;
          });
        }
        if (message.type === 'sent' && message.eventId === eventId) setSentCount((count) => count + 1);
        if (message.type === 'changed') void readPhone();
      }),
    [eventId, readPhone],
  );

  const enter = useCallback(
    async (displayName: string) => {
      const name = displayName.trim() || null;
      const base: StoredSession = { eventId, slug, token: null, key: accessKey, displayName: name, shotsUsed: 0 };
      try {
        const joined = await join(slug, { displayName: name, key: accessKey });
        const ready = { ...base, token: joined.token, shotsUsed: joined.guest.shotsUsed };
        await saveSession(ready).catch(() => {});
        setSession(ready);
      } catch (error) {
        if (isShutOut(error)) router.refresh();
        if (!(error instanceof UnreachableError)) throw error;
        // No signal at the door: let them in, and sign in with the first upload.
        await saveSession(base);
        setSession(base);
      }
    },
    [accessKey, eventId, router, slug],
  );

  const add = useCallback(
    async (media: NewMedia) => {
      const clientId = crypto.randomUUID();
      await addToQueue(
        {
          clientId,
          eventId,
          slug,
          kind: media.kind,
          source: media.source,
          mimeType: media.mimeType,
          sizeBytes: media.original.byteLength,
          width: media.width,
          height: media.height,
          durationMs: media.durationMs ?? null,
          capturedAt: media.capturedAt.toISOString(),
          filename: media.filename ?? null,
          reserved: false,
          state: media.film ? 'raw' : 'waiting',
          reason: null,
          film: media.film ?? null,
          attempts: 0,
          nextAttemptAt: 0,
          createdAt: Date.now(),
        },
        { clientId, original: media.original, thumbnail: media.thumbnail, clean: null },
      );
      await readPhone();
      announce({ type: 'changed' });
      void keepPhotosSafe();
      if (!media.film) void syncQueue();
      return clientId;
    },
    [eventId, readPhone, slug],
  );

  const finish = useCallback(
    async (clientId: string, print: { image: ArrayBuffer; thumbnail: ArrayBuffer | null }) => {
      await finishRaw(clientId, print);
      await readPhone();
      announce({ type: 'changed' });
      void syncQueue();
    },
    [readPhone],
  );

  return useMemo(() => {
    // Photos on hold still use up shots: they go out as soon as there is room.
    const pending = items.filter((item) => item.state !== 'rejected');
    const uncounted = pending.filter((item) => !item.reserved && usesShot(item.kind)).length;
    const used = (session?.shotsUsed ?? 0) + uncounted;
    return {
      event,
      session,
      accessKey,
      clockOffset,
      waiting: pending.filter((item) => !isOnHold(item)),
      refused: items.filter((item) => item.state === 'rejected' || isOnHold(item)),
      sending,
      sentCount,
      used,
      left: shotsLeft(event.shotLimit, used),
      isBlocked: state.guest?.isBlocked ?? false,
      enter,
      add,
      finish,
      refresh,
    };
  }, [accessKey, add, clockOffset, enter, event, finish, items, refresh, sending, sentCount, session, state.guest]);
}

/** Asks the browser not to clear our storage, and to wake the service worker when the signal returns. */
async function keepPhotosSafe(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
    const registration = await navigator.serviceWorker?.getRegistration();
    const sync = (registration as (ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }) | undefined)?.sync;
    await sync?.register('upload-queue');
  } catch {
    // Extras. The page itself keeps retrying without them.
  }
}
