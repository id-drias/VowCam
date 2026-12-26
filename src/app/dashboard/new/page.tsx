import type { Metadata } from 'next';
import { Suspense } from 'react';
import { EventForm } from '@/components/host/event-form/event-form';
import { requireHost } from '@/server/auth/session';
import { createEventAction } from '@/server/events/actions';
import { readHandOff } from '@/server/events/hand-off';

export const metadata: Metadata = { title: 'New event' };

export default function NewEventPage({ searchParams }: PageProps<'/dashboard/new'>) {
  return (
    <>
      <h1 className="font-display text-3xl sm:text-4xl">Set up an event</h1>
      <p className="mt-3 mb-10 max-w-2xl text-lg">
        Fill it in like the back of a film envelope. You can change everything later, right up to the day.
      </p>
      <Suspense fallback={<div className="h-[60rem] border-t-2 border-tint-2" />}>
        <NewEventForm searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function NewEventForm({ searchParams }: Pick<PageProps<'/dashboard/new'>, 'searchParams'>) {
  const { values, pass, locale, path } = readHandOff(await searchParams);
  await requireHost(path);
  return (
    <EventForm
      // "New event" on a form filled in by the website starts a blank one.
      key={path}
      action={createEventAction}
      initial={values}
      pass={pass}
      locale={locale}
      tier="free"
      submitLabel="Create event"
      pendingLabel="Creating your event"
    />
  );
}
