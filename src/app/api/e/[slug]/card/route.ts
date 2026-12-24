import { getEventBySlug } from '@/server/events/queries';
import { tryKey } from '@/server/guest/access';
import { drawLinkCard } from '@/server/print/card';

/** The picture under a shared link. Chat apps fetch it without cookies, so the code comes in the address. */
export async function GET(request: Request, context: RouteContext<'/api/e/[slug]/card'>) {
  const event = await getEventBySlug((await context.params).slug);
  const key = new URL(request.url).searchParams.get('k');
  const opens = event !== null && (await tryKey(event, key, request.headers)).opens;
  const card = await drawLinkCard(opens ? event : { title: '', accentColor: '#f0a428' });
  return new Response(new Uint8Array(card), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' },
  });
}
