import { Suspense } from 'react';
import { EventTabs } from '@/components/host/event-tabs';
import { eventStatus } from '@/lib/event-status';
import { formatEventDate } from '@/lib/time';
import { loadHostEvent } from '@/server/events/load';

export default function EventLayout({ children, params }: LayoutProps<'/dashboard/events/[id]'>) {
  return (
    <>
      <Suspense fallback={<div className="h-40" />}>
        <EventHeader params={params} />
      </Suspense>
      <div className="pt-8 sm:pt-10">{children}</div>
    </>
  );
}

async function EventHeader({ params }: Pick<LayoutProps<'/dashboard/events/[id]'>, 'params'>) {
  const { event } = await loadHostEvent((await params).id);
  const status = eventStatus(event, new Date());
  return (
    <>
      <div className="flex items-start gap-4">
        <span className="mt-1.5 h-9 w-4 flex-none border-2 border-ink" style={{ background: event.accentColor }} aria-hidden="true" />
        <div className="min-w-0">
          <h1 className="font-display text-3xl leading-tight break-words sm:text-4xl" dir="auto">
            {event.title}
          </h1>
          <p className="mt-2 text-ink-soft">
            {formatEventDate(event.eventDate)}. {status.label}.
          </p>
        </div>
      </div>
      <EventTabs eventId={event.id} />
    </>
  );
}
