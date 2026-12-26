import { after } from 'next/server';
import { enterEvent } from '@/server/guest/access';
import { touchGuest } from '@/server/guest/join';
import { isFilmNews, tellDeveloped } from '@/server/events/notices';
import { toGuestState } from '@/server/guest/view';
import { guestJson } from '@/server/http/responses';

/** Phones ask for this when they wake up: is the camera still open, have the photos developed, how many shots are left. */
export async function GET(request: Request, context: RouteContext<'/api/e/[slug]/state'>) {
  const access = await enterEvent(request, (await context.params).slug);
  if (access.denied) return access.denied;
  const { event, guest } = access;
  if (guest) after(() => touchGuest(guest.id));
  if (isFilmNews(event)) after(() => tellDeveloped(event));
  return guestJson(await toGuestState(event, guest));
}
