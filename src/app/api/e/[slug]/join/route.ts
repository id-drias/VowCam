import { z } from 'zod';
import { tellFull } from '@/server/events/notices';
import { getEventBySlug } from '@/server/events/queries';
import { findGuest, guestCookieName, keyRefused, tryKey } from '@/server/guest/access';
import { joinEvent, renameGuest } from '@/server/guest/join';
import { toGuestView } from '@/server/guest/view';
import { config } from '@/server/env';
import { clientNetwork, guestError, guestJson } from '@/server/http/responses';
import { rateLimit } from '@/server/rate-limit';

const bodySchema = z.object({
  displayName: z.string().trim().max(40).nullish(),
  key: z.string().max(40).nullish(),
  token: z.string().max(200).nullish(),
  /** When the oldest photo waiting on the phone was taken. Gets a phone that was offline into an event that has closed. */
  capturedAt: z.iso.datetime({ offset: true }).nullish(),
});

const YEAR = 365 * 24 * 60 * 60;

export async function POST(request: Request, context: RouteContext<'/api/e/[slug]/join'>) {
  const { slug } = await context.params;
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return guestError('invalid_request');

  const event = await getEventBySlug(slug);
  if (!event) return guestError('not_found');
  const displayName = body.data.displayName || null;

  // A phone that already joined keeps its shots; joining again only updates the name.
  const cookie = request.headers.get('cookie')?.match(new RegExp(`${guestCookieName(event.id)}=([^;]+)`))?.[1];
  const token = body.data.token ?? (cookie ? decodeURIComponent(cookie) : null);
  const known = await findGuest(event.id, token);
  if (known && token) {
    const guest = displayName && displayName !== known.displayName ? await renameGuest(known.id, displayName) : known;
    return withCookie(event.id, token, { guest: toGuestView(guest), token });
  }

  const check = await tryKey(event, body.data.key, request.headers);
  if (!check.opens) return keyRefused(check);
  // Everyone at a venue shares one address, so this is per event and generous.
  const joins = await rateLimit(`join:${event.id}:${clientNetwork(request.headers)}`, 400, 10 * 60);
  if (!joins.allowed) return guestError('too_many_requests', {}, { 'Retry-After': String(joins.retryAfterSeconds) });

  const result = await joinEvent(event, displayName, body.data.capturedAt ? new Date(body.data.capturedAt) : null);
  if (!result.ok) {
    await tellFull(event, result.code);
    return guestError(result.code);
  }
  return withCookie(event.id, result.token, { guest: toGuestView(result.guest), token: result.token });
}

function withCookie(eventId: string, token: string, body: unknown): Response {
  const secure = config().appUrl?.startsWith('https://') ? '; Secure' : '';
  const cookie = `${guestCookieName(eventId)}=${encodeURIComponent(token)}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Lax${secure}`;
  return guestJson(body, { headers: { 'Set-Cookie': cookie } });
}
