'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { call, isShutOut } from '@/client/guest/api';
import type { LiveResponse } from '@/lib/media-view';
import { randomFrom } from '@/client/film/develop';
import { addToPlaylist, EMPTY_PLAYLIST, nextSlide, putBack, removeFromPlaylist, type Playlist, type Slide } from './playlist';

const POLL_MS = 5_000;
const LINKS_STAY_FRESH_MS = 45 * 60_000;

type LiveEvent = Pick<LiveResponse, 'locked' | 'revealAt' | 'isActive' | 'mediaCount'>;

interface ShowState {
  playlist: Playlist;
  /** Leaves the screen while the next one comes in. */
  previous: Slide | null;
  current: Slide | null;
  /** Already on the page but invisible, so its pictures are loaded when their turn comes. */
  upcoming: Slide | null;
}

type Action =
  | { type: 'answer'; answer: LiveResponse; isFirst: boolean; isWhole: boolean; seed: number }
  | { type: 'advance'; invite: boolean; seed: number };

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

const isShowing = (slide: Slide | null, ids: string[]) => slide?.items.some((item) => ids.includes(item.id)) ?? false;

/** Puts a slide in every empty place, starting with the one on screen. */
function fill(state: ShowState, invite: boolean, seed: number): ShowState {
  let { playlist, current, upcoming } = state;
  const options = { invite, random: randomFrom(seed) };
  if (!current) {
    current = upcoming;
    upcoming = null;
  }
  if (!current) [current, playlist] = nextSlide(playlist, options);
  if (!upcoming) [upcoming, playlist] = nextSlide(playlist, options);
  return { ...state, playlist, current, upcoming };
}

function reduce(state: ShowState, action: Action): ShowState {
  if (action.type === 'advance') {
    return fill({ ...state, previous: state.current, current: state.upcoming, upcoming: null }, action.invite, action.seed);
  }
  const { answer, isFirst, isWhole } = action;
  if (answer.locked) return { playlist: EMPTY_PLAYLIST, previous: null, current: null, upcoming: null };

  const wasEmpty = state.playlist.library.size === 0;
  let playlist = addToPlaylist(removeFromPlaylist(state.playlist, answer.gone), answer.items, { asNew: !isFirst, isWhole });
  // The first photo of the night replaces the "scan me" slide at once.
  const keepsCurrent = !isShowing(state.current, answer.gone) && !(wasEmpty && answer.items.length > 0);
  let upcoming = isShowing(state.upcoming, answer.gone) ? null : state.upcoming;
  if (upcoming && !upcoming.isNew && playlist.fresh.length > state.playlist.fresh.length) {
    // A new photo takes the next place rather than waiting its turn.
    playlist = putBack(playlist, upcoming);
    upcoming = null;
  }
  const previous = isShowing(state.previous, answer.gone) ? null : state.previous;
  return fill({ playlist, previous, current: keepsCurrent ? state.current : null, upcoming }, answer.isActive, action.seed);
}

export interface LiveShow extends Pick<ShowState, 'previous' | 'current' | 'upcoming'> {
  event: LiveEvent;
  /** Server time minus this computer's time. */
  clockOffset: number;
  advance: () => void;
  /** Asks the server right now, for the moment the countdown ends. */
  check: () => void;
}

/** Keeps the projector in step with the party: new photos in, hidden photos out, links renewed. */
export function useLiveShow(slug: string, accessKey: string | null, initial: LiveEvent, onShutOut: () => void): LiveShow {
  const [state, dispatch] = useReducer(reduce, { playlist: EMPTY_PLAYLIST, previous: null, current: null, upcoming: null });
  const { previous, current, upcoming } = state;
  const [event, setEvent] = useState<LiveEvent>(initial);
  const [clockOffset, setClockOffset] = useState(0);
  const memory = useRef({ since: null as string | null, loadedAt: 0, showing: [] as string[] });

  useEffect(() => {
    memory.current.showing = [current, upcoming].flatMap((slide) => slide?.items.map((item) => item.id) ?? []);
  }, [current, upcoming]);

  const check = useCallback(async () => {
    const { loadedAt, showing } = memory.current;
    // Signed links run out. Asking without "since" brings the whole album back with new ones.
    const since = Date.now() - loadedAt > LINKS_STAY_FRESH_MS ? null : memory.current.since;
    const query = new URLSearchParams();
    if (since) query.set('since', since);
    if (showing.length > 0) query.set('showing', showing.join(','));
    try {
      const askedAt = Date.now();
      const answer = await call<LiveResponse>(`/api/e/${slug}/live?${query}`, { cache: 'no-store' }, { key: accessKey }, 10_000);
      if (!since) memory.current.loadedAt = askedAt;
      const isFirst = memory.current.since === null;
      // While locked nothing is remembered, so the reveal starts with a full album.
      memory.current.since = answer.locked ? null : answer.serverTime;
      setClockOffset(new Date(answer.serverTime).getTime() - (askedAt + Date.now()) / 2);
      setEvent(answer);
      dispatch({ type: 'answer', answer, isFirst, isWhole: !since, seed: newSeed() });
    } catch (error) {
      if (isShutOut(error)) onShutOut();
      // No connection: the show goes on with the photos it has.
    }
  }, [accessKey, onShutOut, slug]);

  useEffect(() => {
    const first = setTimeout(() => void check(), 0);
    const timer = setInterval(() => void check(), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [check]);

  const advance = useCallback(() => dispatch({ type: 'advance', invite: event.isActive, seed: newSeed() }), [event.isActive]);
  const checkNow = useCallback(() => void check(), [check]);
  return { previous, current, upcoming, event, clockOffset, advance, check: checkNow };
}
