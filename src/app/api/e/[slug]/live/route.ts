import { isRevealed } from '@/lib/event-rules';
import type { LiveResponse } from '@/lib/media-view';
import { isUuid } from '@/server/events/queries';
import { enterEvent } from '@/server/guest/access';
import { guestJson } from '@/server/http/responses';
import { findGone, listSince } from '@/server/media/queries';

const FIRST_LOAD = 200;
const PER_POLL = 40;
const MAX_SHOWING = 12;

/**
 * What the projector asks for every few seconds. `since` is the server time from
 * its previous answer. `showing` lists the pictures on screen and up next, so one
 * the hosts have just hidden is gone within seconds.
 */
export async function GET(request: Request, context: RouteContext<'/api/e/[slug]/live'>) {
  const access = await enterEvent(request, (await context.params).slug);
  if (access.denied) return access.denied;
  const { event } = access;

  // Taken before the query, so a photo that lands in between shows up next time instead of never.
  const serverTime = new Date();
  const locked = !isRevealed(event, serverTime);
  const params = new URL(request.url).searchParams;
  const since = new Date(params.get('since') ?? '');
  const from = Number.isNaN(since.getTime()) ? null : since;
  const showing = (params.get('showing') ?? '').split(',').filter(isUuid).slice(0, MAX_SHOWING);
  const [items, gone] = locked
    ? [[], showing]
    : await Promise.all([listSince(event.id, from, from ? PER_POLL : FIRST_LOAD), findGone(event.id, showing)]);

  return guestJson({
    locked,
    revealAt: event.revealAt?.toISOString() ?? null,
    isActive: event.isActive,
    mediaCount: event.mediaCount,
    serverTime: serverTime.toISOString(),
    items,
    gone,
  } satisfies LiveResponse);
}
