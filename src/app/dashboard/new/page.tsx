import type { Metadata } from 'next';
import { Suspense } from 'react';
import { EventForm } from '@/components/host/event-form/event-form';
import { requireHost } from '@/server/auth/session';
import { createEventAction } from '@/server/events/actions';
import { NEW_EVENT_VALUES } from '@/server/events/form-values';

export const metadata: Metadata = { title: 'New event' };

export default function NewEventPage() {
  return (
    <>
      <h1 className="font-display text-3xl sm:text-4xl">Set up an event</h1>
      <p className="mt-3 mb-10 max-w-2xl text-lg">
        Fill it in like the back of a film envelope. You can change everything later, right up to the day.
      </p>
      <Suspense fallback={<div className="h-[60rem] border-t-2 border-tint-2" />}>
        <NewEventForm />
      </Suspense>
    </>
  );
}

async function NewEventForm() {
  await requireHost('/dashboard/new');
  return (
    <EventForm
      action={createEventAction}
      initial={NEW_EVENT_VALUES}
      tier="free"
      submitLabel="Create event"
      pendingLabel="Creating your event"
    />
  );
}
