import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CoverPhoto } from '@/components/host/cover-photo';
import { DeleteEvent } from '@/components/host/delete-event';
import { EventForm } from '@/components/host/event-form/event-form';
import { updateEventAction } from '@/server/events/actions';
import { eventFormValues } from '@/server/events/form-values';
import { loadHostEvent } from '@/server/events/load';
import { getStorage } from '@/server/storage';

export const metadata: Metadata = { title: 'Event settings' };

export default function SettingsPage({ params }: PageProps<'/dashboard/events/[id]/settings'>) {
  return (
    <Suspense fallback={<div className="h-[60rem] border-t-2 border-tint-2" />}>
      <Settings params={params} />
    </Suspense>
  );
}

async function Settings({ params }: Pick<PageProps<'/dashboard/events/[id]/settings'>, 'params'>) {
  const { event } = await loadHostEvent((await params).id);
  return (
    <>
      <CoverPhoto eventId={event.id} initialUrl={event.coverKey && (await getStorage().signDownload(event.coverKey))} />
      <EventForm
        action={updateEventAction.bind(null, event.id)}
        initial={eventFormValues(event)}
        tier={event.tier}
        submitLabel="Save changes"
        pendingLabel="Saving"
        existing
      />
      <DeleteEvent eventId={event.id} title={event.title} />
    </>
  );
}
