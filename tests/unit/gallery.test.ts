import { describe, expect, it } from 'vitest';
import { columnCount, layoutMasonry } from '@/client/gallery/masonry';
import { appendPage, compareNewest, insertByTime } from '@/client/gallery/merge';
import { addToPlaylist, EMPTY_PLAYLIST, INVITE_EVERY, nextSlide, putBack, removeFromPlaylist, SLIDE_MS, slideTime, type Playlist, type Slide } from '@/client/live/playlist';
import { formatBytes } from '@/lib/bytes';
import { isLocalAddress } from '@/lib/guest-url';
import { LIVE_LIBRARY, type MediaView } from '@/lib/media-view';
import { usualPaper } from '@/lib/signs';

const photo = (id: string, minute = 0, overrides: Partial<MediaView> = {}): MediaView => ({
  id,
  kind: 'PHOTO',
  url: `/${id}`,
  thumbnailUrl: null,
  downloadUrl: `/${id}?d`,
  fileName: `${id}.jpg`,
  mimeType: 'image/jpeg',
  width: 4,
  height: 3,
  durationMs: null,
  capturedAt: new Date(Date.UTC(2027, 5, 12, 20, minute)).toISOString(),
  by: null,
  isFeatured: false,
  ...overrides,
});
const ids = (items: { id: string }[]) => items.map((item) => item.id).join('');

describe('masonry', () => {
  const ratios = Array.from({ length: 40 }, (_, i) => [0.75, 1.5, 1, 0.5625, 3, 0.2][i % 6]!);

  it('never overlaps and never runs out of the sides', () => {
    for (const width of [320, 390, 768, 1280]) {
      const { boxes, height } = layoutMasonry(ratios, width);
      for (const [i, a] of boxes.entries()) {
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.x + a.width).toBeLessThanOrEqual(width + 0.01);
        expect(a.y + a.height).toBeLessThanOrEqual(height);
        for (const b of boxes.slice(i + 1)) {
          const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
          expect(apart).toBe(true);
        }
      }
    }
  });

  it('leaves earlier pictures where they are when more arrive', () => {
    const before = layoutMasonry(ratios.slice(0, 20), 390).boxes;
    expect(layoutMasonry(ratios, 390).boxes.slice(0, 20)).toEqual(before);
  });

  it('keeps the columns about level', () => {
    const { boxes, height } = layoutMasonry(ratios, 1280);
    const columns = new Map<number, number>();
    for (const box of boxes) columns.set(box.x, Math.max(columns.get(box.x) ?? 0, box.y + box.height));
    expect(columns.size).toBe(columnCount(1280));
    const tallest = Math.max(...boxes.map((box) => box.height));
    expect(height - Math.min(...columns.values())).toBeLessThanOrEqual(tallest + 6);
  });

  it('copes with an empty album', () => expect(layoutMasonry([], 390)).toEqual({ boxes: [], height: 0 }));
});

describe('keeping an open gallery up to date', () => {
  const onScreen = [photo('e', 50), photo('d', 40), photo('c', 30), photo('b', 20), photo('a', 10)];

  it('finds what came in and what the hosts took down', () => {
    const page = { items: [photo('f', 55), photo('e', 50), photo('c', 30)], nextCursor: 'more' };
    const { added, kept } = compareNewest(onScreen, page);
    expect(ids(added)).toBe('f');
    // d is gone. a and b are older than this page, so nothing is known about them.
    expect(ids(kept)).toBe('ecba');
    expect(ids(insertByTime(kept, added))).toBe('fecba');
  });

  it('drops everything missing when the page is the whole album', () => {
    expect(ids(compareNewest(onScreen, { items: [photo('b', 20)], nextCursor: null }).kept)).toBe('b');
    expect(compareNewest(onScreen, { items: [], nextCursor: null }).kept).toEqual([]);
  });

  it('files a late upload where it belongs', () => expect(ids(insertByTime(onScreen, [photo('x', 25)]))).toBe('edcxba'));

  it('does not repeat a picture when pages overlap', () => {
    expect(ids(appendPage(onScreen, { items: [photo('a', 10), photo('z', 0)], nextCursor: null }))).toBe('edcbaz');
  });
});

describe('the slideshow', () => {
  const options = { invite: true, random: () => 0.42 };
  const run = (start: Playlist, count: number) => {
    const slides: Slide[] = [];
    let playlist = start;
    for (let i = 0; i < count; i++) {
      const [slide, next] = nextSlide(playlist, options);
      slides.push(slide);
      playlist = next;
    }
    return { slides, playlist };
  };
  const landscapes = Array.from({ length: 8 }, (_, i) => photo(`l${i}`));
  const portrait = (id: string) => photo(id, 0, { width: 3, height: 4 });

  it('asks people to scan while there is nothing to show', () => {
    expect(run(EMPTY_PLAYLIST, 3).slides.every((slide) => slide.items.length === 0)).toBe(true);
  });

  it('shows everything once before anything repeats', () => {
    const { slides } = run(addToPlaylist(EMPTY_PLAYLIST, landscapes, { asNew: false }), 16);
    const shown = slides.filter((slide) => slide.items.length > 0).map((slide) => slide.items[0]!.id);
    expect(new Set(shown.slice(0, 8)).size).toBe(8);
  });

  it('gives the whole screen to the code now and then, but never while the camera is closed', () => {
    const start = addToPlaylist(EMPTY_PLAYLIST, landscapes, { asNew: false });
    const invites = run(start, INVITE_EVERY * 2 + 1).slides.flatMap((slide, i) => (slide.items.length === 0 ? [i] : []));
    expect(invites).toEqual([INVITE_EVERY, INVITE_EVERY * 2]);
    let playlist: Playlist = start;
    for (let i = 0; i < 40; i++) {
      const [slide, next] = nextSlide(playlist, { ...options, invite: false });
      expect(slide.items.length).toBeGreaterThan(0);
      playlist = next;
    }
  });

  it('puts two portraits side by side, and shows a lonely one alone', () => {
    const pair = run(addToPlaylist(EMPTY_PLAYLIST, [portrait('p1'), landscapes[0]!, portrait('p2')], { asNew: false }), 2).slides;
    expect(pair.map((slide) => ids(slide.items)).sort()).toEqual(['l0', 'p1p2']);
    expect(run(addToPlaylist(EMPTY_PLAYLIST, [portrait('p1'), landscapes[0]!], { asNew: false }), 2).slides.map((s) => s.items.length)).toEqual([1, 1]);
  });

  it('lets new photos jump the queue', () => {
    const { playlist } = run(addToPlaylist(EMPTY_PLAYLIST, landscapes, { asNew: false }), 2);
    const [slide] = nextSlide(addToPlaylist(playlist, [photo('new')], { asNew: true }), options);
    expect(slide).toMatchObject({ isNew: true, items: [{ id: 'new' }] });
  });

  it('never shows a photo the hosts have hidden', () => {
    const start = addToPlaylist(EMPTY_PLAYLIST, landscapes, { asNew: false });
    const { slides } = run(removeFromPlaylist(start, ['l3', 'l4']), 30);
    expect(slides.flatMap((slide) => slide.items).some((item) => ['l3', 'l4'].includes(item.id))).toBe(false);
  });

  it('brings a slide back if something newer took its place', () => {
    const [slide, playlist] = nextSlide(addToPlaylist(EMPTY_PLAYLIST, landscapes, { asNew: false }), options);
    const { slides } = run(putBack(playlist, slide), 8);
    expect(new Set(slides.flatMap((entry) => entry.items.map((item) => item.id))).size).toBe(8);
  });

  it('keeps no picture whose link was left out of a renewal', () => {
    const album = (from: number, to: number, url: string) => Array.from({ length: to - from }, (_, i) => photo(`n${from + i}`, 0, { url }));
    let playlist = addToPlaylist(EMPTY_PLAYLIST, album(0, 200, '/old'), { asNew: false, isWhole: true });
    for (const item of album(200, 700, '/old')) playlist = addToPlaylist(playlist, [item], { asNew: true });
    // A reload brings the newest pictures only, as many as the screen keeps.
    const renewed = addToPlaylist(playlist, album(700 - LIVE_LIBRARY, 700, '/renewed'), { asNew: true, isWhole: true });
    expect(renewed.library.size).toBe(LIVE_LIBRARY);
    const { slides } = run({ ...renewed, fresh: [], round: [] }, LIVE_LIBRARY);
    expect(slides.flatMap((slide) => slide.items).filter((item) => item.url === '/old')).toEqual([]);
  });

  it('does not present pictures from earlier as just taken when a reload reaches further back', () => {
    const album = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => photo(`n${from + i}`));
    const start = addToPlaylist(EMPTY_PLAYLIST, album(50, 100), { asNew: false, isWhole: true });
    const reloaded = addToPlaylist(start, [...album(40, 60), ...album(70, 102)], { asNew: true, isWhole: true });
    expect(reloaded.fresh).toEqual(['n100', 'n101']);
    expect(reloaded.round).toEqual(expect.arrayContaining(album(40, 50).map((item) => item.id)));
  });

  it('shows a photo taken just now soon, even after hundreds were approved at once', () => {
    const album = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => photo(`n${from + i}`));
    const start = addToPlaylist(EMPTY_PLAYLIST, album(0, 5), { asNew: false, isWhole: true });
    const caughtUp = addToPlaylist(start, album(5, 300), { asNew: true });
    const { slides } = run(addToPlaylist(caughtUp, [photo('now')], { asNew: true }), 335);
    const shown = slides.flatMap((slide) => slide.items.map((item) => item.id));
    expect(shown.indexOf('now')).toBeLessThan(45);
    expect(slides.slice(0, 80).some((slide) => slide.items.length === 0)).toBe(true);
    // The others still have their turn before anything repeats.
    expect(album(5, 300).filter(({ id }) => !shown.includes(id))).toEqual([]);
  });

  it('gives a clip time to play, but not one this browser cannot show', () => {
    const slide = (item: MediaView): Slide => ({ id: item.id, items: [item], isNew: false });
    const clip = photo('clip', 0, { kind: 'VIDEO', thumbnailUrl: '/clip-small' });
    expect(slideTime(slide(photo('p')), false)).toBe(SLIDE_MS);
    expect(slideTime(slide(clip), false)).toBe(60_000);
    expect(slideTime(slide(clip), true)).toBe(SLIDE_MS);
    // With no still picture either, there is nothing to look at.
    expect(slideTime(slide({ ...clip, thumbnailUrl: null }), true)).toBeLessThan(SLIDE_MS / 2);
  });

  it('empties the show when a reload finds nothing to see', () => {
    const start = addToPlaylist(EMPTY_PLAYLIST, landscapes, { asNew: false, isWhole: true });
    expect(addToPlaylist(start, [], { asNew: true, isWhole: true }).library.size).toBe(0);
  });

  it('renews links without showing old photos as new', () => {
    const start = addToPlaylist(EMPTY_PLAYLIST, landscapes, { asNew: false });
    const renewed = addToPlaylist(start, [{ ...landscapes[0]!, url: '/fresh' }], { asNew: true });
    expect(renewed.fresh).toEqual([]);
    expect(renewed.library.get('l0')!.url).toBe('/fresh');
  });
});

describe('small print', () => {
  it('writes sizes the way people say them', () => {
    expect([0, 500, 840 * 1024, 12.3 * 1024 ** 2, 4.56 * 1024 ** 3, 1001 * 1024].map(formatBytes)).toEqual([
      '0 KB', '1 KB', '840 KB', '12 MB', '4.6 GB', '1 MB',
    ]);
  });

  it('knows which addresses a phone cannot reach', () => {
    expect(['http://localhost:3000', 'http://127.0.0.1:3000', 'http://app.localhost'].every(isLocalAddress)).toBe(true);
    expect(['https://vowcam.example', 'http://192.168.1.20:3000', 'https://localhost.example.com'].some(isLocalAddress)).toBe(false);
  });

  it('guesses the paper in the printer', () => {
    expect(['en-US,en;q=0.9', 'es-MX', 'fr-CA,fr'].map(usualPaper)).toEqual(['letter', 'letter', 'letter']);
    expect(['en-GB', 'fr-FR,en-US;q=0.5', 'ar', null].map(usualPaper)).toEqual(['a4', 'a4', 'a4', 'a4']);
  });
});
