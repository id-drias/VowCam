import type { MediaKind } from '@/lib/media-rules';
import { HOST_FILTERS, type HostFilter } from '@/lib/media-view';
import { isUuid } from '@/server/events/queries';
import { enterAsHost } from '@/server/http/host-api';
import { listForHost, openHostGallery } from '@/server/media/queries';

const KINDS: Record<string, MediaKind> = { photo: 'PHOTO', video: 'VIDEO', audio: 'AUDIO' };

export async function GET(request: Request, context: RouteContext<'/api/host/events/[id]/media'>) {
  const access = await enterAsHost((await context.params).id);
  if (access.denied) return access.denied;

  const params = new URL(request.url).searchParams;
  const filter = params.get('filter') as HostFilter;
  const guest = params.get('guest');
  const cursor = params.get('cursor');
  const query = {
    filter: HOST_FILTERS.includes(filter) ? filter : 'all',
    kind: KINDS[params.get('type') ?? ''] ?? null,
    guestId: guest && isUuid(guest) ? guest : null,
  };
  const page = cursor ? await listForHost(access.event.id, { ...query, cursor }) : await openHostGallery(access.event.id, query);
  return Response.json(page, { headers: { 'Cache-Control': 'no-store' } });
}
