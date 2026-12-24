import { cookies } from 'next/headers';
import { calendarFile } from '@/lib/calendar';
import { guestUrl } from '@/lib/guest-url';
import { getAppUrl } from '@/server/app-url';
import { getEventBySlug } from '@/server/events/queries';
import { findGuest, guestCookieName, keyRefused, tryKey } from '@/server/guest/access';
import { guestError } from '@/server/http/responses';

/** A calendar entry for the moment the photos develop. Opened as a plain link, so the code comes in the address. */
export async function GET(request: Request, context: RouteContext<'/api/e/[slug]/calendar'>) {
  const event = await getEventBySlug((await context.params).slug);
  if (!event?.revealAt) return guestError('not_found');
  const cookie = (await cookies()).get(guestCookieName(event.id))?.value;
  if (!(await findGuest(event.id, cookie))) {
    const check = await tryKey(event, new URL(request.url).searchParams.get('k'), request.headers);
    if (!check.opens) return keyRefused(check);
  }

  const url = `${guestUrl(await getAppUrl(), event)}#photos`;
  const file = calendarFile(
    { uid: `reveal-${event.id}`, title: `${event.title}: the photos develop`, description: url, url, start: event.revealAt },
    new Date(),
  );
  return new Response(file, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="photos-develop.ics"',
      'Cache-Control': 'no-store',
    },
  });
}
