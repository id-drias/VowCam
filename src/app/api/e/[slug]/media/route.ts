import { isRevealed } from '@/lib/event-rules';
import type { MediaKind } from '@/lib/media-rules';
import { enterEvent } from '@/server/guest/access';
import { guestError, guestJson } from '@/server/http/responses';
import { listForGuests, openGallery } from '@/server/media/queries';

const KINDS: Record<string, MediaKind> = { photo: 'PHOTO', video: 'VIDEO', audio: 'AUDIO' };

/** The shared gallery. Until the reveal time this answers "locked" and nothing else, so nothing can leak early. */
export async function GET(request: Request, context: RouteContext<'/api/e/[slug]/media'>) {
  const access = await enterEvent(request, (await context.params).slug);
  if (access.denied) return access.denied;
  const { event } = access;
  if (!isRevealed(event)) return guestError('locked', { revealAt: event.revealAt, mediaCount: event.mediaCount });

  const params = new URL(request.url).searchParams;
  const kind = KINDS[params.get('type') ?? ''] ?? null;
  const cursor = params.get('cursor');
  if (!kind && !cursor) return guestJson(await openGallery(event.id));
  return guestJson({ ...(await listForGuests(event.id, kind, cursor)), favourites: [] });
}
