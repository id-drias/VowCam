import type { MediaView } from '@/lib/media-view';

export interface Page<Item extends MediaView> {
  items: Item[];
  nextCursor: string | null;
}

const isNewerOrSame = (a: MediaView, b: MediaView) => a.capturedAt >= b.capturedAt;

/**
 * Compares what is on screen with a fresh first page. Finds what came in since,
 * and drops what the hosts have taken down. Pictures that stay keep their old
 * links, so the browser does not load them again.
 */
export function compareNewest<Item extends MediaView>(current: Item[], page: Page<Item>): { added: Item[]; kept: Item[] } {
  const known = new Set(current.map((item) => item.id));
  const stillThere = new Set(page.items.map((item) => item.id));
  const oldest = page.items.at(-1);
  const coveredByPage = (item: Item) => page.nextCursor === null || (oldest !== undefined && isNewerOrSame(item, oldest));
  return {
    added: page.items.filter((item) => !known.has(item.id)),
    kept: current.filter((item) => stillThere.has(item.id) || !coveredByPage(item)),
  };
}

/** Newest first. Late uploads find their place between the others. */
export function insertByTime<Item extends MediaView>(current: Item[], added: Item[]): Item[] {
  if (added.length === 0) return current;
  return [...added, ...current].sort((a, b) => (a.capturedAt < b.capturedAt ? 1 : a.capturedAt > b.capturedAt ? -1 : 0));
}

export function appendPage<Item extends MediaView>(current: Item[], page: Page<Item>): Item[] {
  const known = new Set(current.map((item) => item.id));
  return [...current, ...page.items.filter((item) => !known.has(item.id))];
}
