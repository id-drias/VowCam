import 'server-only';
import { getHost, type Host } from '@/server/auth/session';
import type { EventRow } from '@/server/db/schema';
import { getHostEvent } from '@/server/events/queries';

type HostAccess = { host: Host; event: EventRow; denied?: undefined } | { denied: Response };

/** For dashboard endpoints: signed in, and the event is theirs. Other people's events look like they do not exist. */
export async function enterAsHost(eventId: string): Promise<HostAccess> {
  const host = await getHost();
  if (!host) return { denied: Response.json({ error: 'signed_out' }, { status: 401 }) };
  const event = await getHostEvent(eventId, host.id);
  return event ? { host, event } : { denied: Response.json({ error: 'not_found' }, { status: 404 }) };
}
