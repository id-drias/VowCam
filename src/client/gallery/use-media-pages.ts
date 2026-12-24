'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefusedError } from '@/client/guest/api';
import type { MediaView } from '@/lib/media-view';
import { appendPage, compareNewest, insertByTime, type Page } from './merge';

const LOOK_AGAIN_MS = 25_000;
/** Links to pictures last at least an hour. Renew them well before that. */
const LINKS_STAY_FRESH_MS = 45 * 60_000;

interface PagesState<Item extends MediaView, First extends Page<Item>> {
  status: 'loading' | 'ready' | 'refused' | 'failed';
  /** Why the server said no. */
  refusal: string | null;
  items: Item[];
  /** The latest answer for the first page, with whatever else it carries. */
  first: First | null;
  /** Arrived while someone was scrolled down. Kept aside so the page does not jump. */
  fresh: Item[];
  nextCursor: string | null;
  loadingMore: boolean;
  loadedAt: number;
}

export interface MediaPages<Item extends MediaView, First extends Page<Item>> extends Omit<PagesState<Item, First>, 'loadedAt'> {
  loadMore: () => void;
  showFresh: () => void;
  retry: () => void;
  /** Looks for changes right now. */
  refresh: () => Promise<void>;
  /** For a picture that fails to load: its link has probably run out. */
  renewLinks: () => void;
  /** Changes what is on screen straight away, ahead of the server. */
  edit: (change: (items: Item[]) => Item[]) => void;
}

interface Options<Item extends MediaView, First extends Page<Item>> {
  /** Must keep its identity while the filters stay the same. */
  fetchPage: (cursor: string | null) => Promise<Page<Item>>;
  fetchFirst: () => Promise<First>;
  /** Stops background refreshes, for example while the viewer is open. */
  paused: boolean;
  /** Any change means something happened that is worth a look straight away. */
  nudge?: number;
}

const atTop = () => window.scrollY < 240;

/** A list of pictures that pages in as you scroll and keeps up with the party. */
export function useMediaPages<Item extends MediaView, First extends Page<Item>>({
  fetchPage,
  fetchFirst,
  paused,
  nudge = 0,
}: Options<Item, First>): MediaPages<Item, First> {
  const [state, setState] = useState<PagesState<Item, First>>(emptyState);

  const fail = useCallback((error: unknown) => {
    const refusal = error instanceof RefusedError ? error.code : null;
    // A lost signal is no reason to clear the pictures that are already there.
    setState((current) => ({
      ...current,
      refusal,
      loadingMore: false,
      status: refusal ? 'refused' : current.items.length > 0 ? 'ready' : 'failed',
    }));
  }, []);

  /** Loads everything on screen again, with new links. */
  const reload = useCallback(
    async (atLeast: number) => {
      try {
        const first = await fetchFirst();
        let { items, nextCursor } = first;
        while (nextCursor && items.length < atLeast) {
          const page = await fetchPage(nextCursor);
          items = appendPage(items, page);
          nextCursor = page.nextCursor;
        }
        setState({ ...emptyState<Item, First>(), status: 'ready', items, nextCursor, first, loadedAt: Date.now() });
      } catch (error) {
        fail(error);
      }
    },
    [fail, fetchFirst, fetchPage],
  );

  const refresh = useCallback(async () => {
    try {
      const first = await fetchFirst();
      setState((current) => {
        if (current.status !== 'ready') {
          const { items, nextCursor } = first;
          return { ...emptyState<Item, First>(), status: 'ready', items, nextCursor, first, loadedAt: Date.now() };
        }
        const { added, kept } = compareNewest(current.items, first);
        const base = { ...current, first };
        return added.length === 0 || atTop()
          ? { ...base, items: insertByTime(kept, added), fresh: [] }
          : { ...base, items: kept, fresh: added };
      });
    } catch (error) {
      fail(error);
    }
  }, [fail, fetchFirst]);

  useEffect(() => {
    const timer = setTimeout(() => void reload(0), 0);
    return () => clearTimeout(timer);
  }, [reload]);

  useEffect(() => {
    if (paused || state.status === 'loading') return;
    const look = () => {
      if (document.visibilityState !== 'visible') return;
      const expired = Date.now() - state.loadedAt > LINKS_STAY_FRESH_MS;
      void (expired && state.status === 'ready' ? reload(state.items.length) : refresh());
    };
    const timer = setInterval(look, LOOK_AGAIN_MS);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [paused, refresh, reload, state.items.length, state.loadedAt, state.status]);

  useEffect(() => {
    if (nudge === 0) return;
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [nudge, refresh]);

  const loadMore = useCallback(() => {
    if (!state.nextCursor || state.loadingMore) return;
    setState((current) => ({ ...current, loadingMore: true }));
    fetchPage(state.nextCursor)
      .then((page) =>
        setState((current) => ({ ...current, items: appendPage(current.items, page), nextCursor: page.nextCursor, loadingMore: false })),
      )
      .catch(fail);
  }, [fail, fetchPage, state.loadingMore, state.nextCursor]);

  const showFresh = useCallback(() => {
    setState((current) => ({ ...current, items: insertByTime(current.items, current.fresh), fresh: [] }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const retry = useCallback(() => {
    setState(emptyState);
    void reload(0);
  }, [reload]);

  const renewLinks = useCallback(() => {
    // One broken file must not turn into a reload loop.
    if (Date.now() - state.loadedAt > 5 * 60_000) void reload(state.items.length);
  }, [reload, state.items.length, state.loadedAt]);

  const edit = useCallback((change: (items: Item[]) => Item[]) => setState((current) => ({ ...current, items: change(current.items) })), []);

  return { ...state, loadMore, showFresh, retry, refresh, renewLinks, edit };
}

function emptyState<Item extends MediaView, First extends Page<Item>>(): PagesState<Item, First> {
  return { status: 'loading', refusal: null, items: [], first: null, fresh: [], nextCursor: null, loadingMore: false, loadedAt: 0 };
}
