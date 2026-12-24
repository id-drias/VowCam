import { BRAND } from '@/lib/brand';
import { guestPath } from '@/lib/guest-url';
import { getEventBySlug } from '@/server/events/queries';
import { tryKey } from '@/server/guest/access';

const ICONS = [
  { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
  { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
  { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
];

/** For guests who put the camera on their home screen: it opens this event, under the hosts' names. */
export async function GET(request: Request, context: RouteContext<'/e/[slug]/manifest.webmanifest'>) {
  const event = await getEventBySlug((await context.params).slug);
  const key = new URL(request.url).searchParams.get('k');
  if (!event || !(await tryKey(event, key, request.headers)).opens) return new Response(null, { status: 404 });
  const manifest = {
    name: event.title,
    short_name: event.title,
    description: BRAND.description,
    start_url: guestPath(event),
    scope: `/e/${event.slug}`,
    display: 'standalone',
    background_color: '#000000',
    theme_color: '#000000',
    icons: ICONS,
  };
  return new Response(JSON.stringify(manifest), {
    headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'private, max-age=3600' },
  });
}
