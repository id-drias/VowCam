import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { requireHost } from '@/server/auth/session';
import { getHostEvent } from './queries';

/** The event behind a dashboard page, or a 404. Shared by the layout and the page within one request. */
export const loadHostEvent = cache(async (eventId: string) => {
  const host = await requireHost(`/dashboard/events/${eventId}`);
  const event = await getHostEvent(eventId, host.id);
  if (!event) notFound();
  return { host, event };
});
