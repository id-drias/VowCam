import 'server-only';
import { getHost, type Host } from '@/server/auth/session';
import type { EventRow } from '@/server/db/schema';
import { getHostEvent } from '@/server/events/queries';
import { rateLimit } from '@/server/rate-limit';

type HostAccess = { host: Host; event: EventRow; denied?: undefined } | { denied: Response };

/** For dashboard endpoints: signed in, and the event is theirs. Other people's events look like they do not exist. */
export async function enterAsHost(eventId: string): Promise<HostAccess> {
  const host = await getHost();
  if (!host) return { denied: Response.json({ error: 'signed_out' }, { status: 401 }) };
  const event = await getHostEvent(eventId, host.id);
  return event ? { host, event } : { denied: Response.json({ error: 'not_found' }, { status: 404 }) };
}

/** For requests that make the server work hard. Far above what anyone does by hand. Returns the answer when it is too much. */
export async function tooMany(what: string, limit: number, seconds: number): Promise<Response | null> {
  const { allowed, retryAfterSeconds } = await rateLimit(what, limit, seconds);
  return allowed ? null : Response.json({ error: 'too_many_requests' }, { status: 429, headers: { 'Retry-After': String(retryAfterSeconds), 'Cache-Control': 'no-store' } });
}
