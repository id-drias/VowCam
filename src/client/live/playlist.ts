import { LIVE_LIBRARY, type MediaView } from '@/lib/media-view';

export interface Slide {
  id: string;
  /** One picture, two portraits side by side, or none for the "scan me" slide. */
  items: MediaView[];
  /** Holds something that arrived while the show was running. */
  isNew: boolean;
}

/** Everything the slideshow knows. Plain data, so each step is a function that returns the next state. */
export interface Playlist {
  library: ReadonlyMap<string, MediaView>;
  /** Just arrived, oldest first. Always shown before anything else. */
  fresh: readonly string[];
  /** Still to come in this round. */
  round: readonly string[];
  shown: number;
}

export const EMPTY_PLAYLIST: Playlist = { library: new Map(), fresh: [], round: [], shown: 0 };

/** After this many slides, the whole screen shows the QR code once. */
export const INVITE_EVERY = 12;

export const ratioOf = (item: MediaView) => (item.width && item.height ? item.width / item.height : 0.75);
const isTallPhoto = (item: MediaView) => item.kind === 'PHOTO' && ratioOf(item) < 0.9;

export const SLIDE_MS = 6_000;
const LONGEST_CLIP_MS = 60_000;
/** Long enough to say that a show of nothing but unplayable clips does not race. */
const NOTHING_TO_SEE_MS = 1_000;

/** Six seconds each, except clips, which play to the end. A clip that cannot be played shows its still picture. */
export function slideTime({ items: [item] }: Slide, isUnplayable: boolean): number {
  if (item?.kind !== 'VIDEO') return SLIDE_MS;
  if (!isUnplayable) return LONGEST_CLIP_MS;
  return item.thumbnailUrl ? SLIDE_MS : NOTHING_TO_SEE_MS;
}

/** How many of a batch jump the queue. With hundreds approved at once, a photo taken a minute later would wait for all of them. */
const MAX_NEWS = 40;

interface AddOptions {
  asNew: boolean;
  /** These items are the whole show, with renewed links. Pictures missing from them have links that run out, so they go. */
  isWhole?: boolean;
}

export function addToPlaylist(playlist: Playlist, items: MediaView[], { asNew, isWhole = false }: AddOptions): Playlist {
  if (items.length === 0 && !isWhole) return playlist;
  const library = new Map(isWhole ? [] : playlist.library);
  // When hosts take pictures down, a reload reaches further back. What comes before a picture we had is not news.
  const lastKnown = items.map((item) => playlist.library.has(item.id)).lastIndexOf(true);
  const isNews = (index: number) => asNew && !(isWhole && index < lastKnown);
  const added = items.flatMap(({ id }, index) => (playlist.library.has(id) ? [] : [{ id, isNews: isNews(index) }]));
  const pick = (news: boolean) => added.filter((item) => item.isNews === news).map((item) => item.id);
  // Known pictures are stored again too: their links have been renewed.
  for (const item of items) library.set(item.id, item);
  for (const id of library.keys()) {
    if (library.size <= LIVE_LIBRARY) break;
    library.delete(id);
  }
  const news = pick(true);
  return {
    ...playlist,
    library,
    fresh: [...playlist.fresh, ...news.slice(-MAX_NEWS)],
    round: [...news.slice(0, -MAX_NEWS), ...playlist.round, ...pick(false)],
  };
}

export function removeFromPlaylist(playlist: Playlist, ids: readonly string[]): Playlist {
  if (ids.length === 0) return playlist;
  const library = new Map(playlist.library);
  for (const id of ids) library.delete(id);
  const stays = (id: string) => !ids.includes(id);
  return { ...playlist, library, fresh: playlist.fresh.filter(stays), round: playlist.round.filter(stays) };
}

/** For a slide that was picked but never shown, because something newer took its place. */
export function putBack(playlist: Playlist, slide: Slide | null): Playlist {
  return slide ? { ...playlist, round: [...slide.items.map((item) => item.id), ...playlist.round] } : playlist;
}

/**
 * Picks the next slide. New photos jump the queue; after that everything comes
 * round once in random order before anything repeats.
 */
export function nextSlide(playlist: Playlist, { invite, random }: { invite: boolean; random: () => number }): [Slide, Playlist] {
  const { library, shown } = playlist;
  const exists = (id: string) => library.has(id);
  let fresh = playlist.fresh.filter(exists);
  let round = playlist.round.filter(exists);
  const isNew = fresh.length > 0;
  const step = { ...playlist, shown: shown + 1 };

  if (library.size === 0 || (invite && !isNew && shown > 0 && shown % INVITE_EVERY === 0)) {
    return [{ id: `invite-${shown}`, items: [], isNew: false }, { ...step, fresh, round }];
  }
  if (!isNew && round.length === 0) round = shuffle([...library.keys()], random);

  const firstId = (isNew ? fresh : round)[0]!;
  const picked = [library.get(firstId)!];
  if (isTallPhoto(picked[0]!)) {
    const partner = [...fresh, ...round].find((id) => id !== firstId && isTallPhoto(library.get(id)!));
    if (partner) picked.push(library.get(partner)!);
  }
  const used = new Set(picked.map((item) => item.id));
  fresh = fresh.filter((id) => !used.has(id));
  round = round.filter((id) => !used.has(id));
  return [{ id: `${shown}-${firstId}`, items: picked, isNew }, { ...step, fresh, round }];
}

function shuffle(ids: string[], random: () => number): string[] {
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  }
  return ids;
}
