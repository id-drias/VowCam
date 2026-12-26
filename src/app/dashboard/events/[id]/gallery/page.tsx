import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DownloadAll } from '@/components/host/gallery/download-all';
import { HostGallery } from '@/components/host/gallery/host-gallery';
import { Surprise } from '@/components/host/gallery/surprise';
import { isRevealed } from '@/lib/event-rules';
import { formatReveal } from '@/lib/time';
import { loadHostEvent } from '@/server/events/load';

export const metadata: Metadata = { title: 'Photos' };

export default function HostGalleryPage({ params, searchParams }: PageProps<'/dashboard/events/[id]/gallery'>) {
  return (
    <Suspense fallback={<div className="h-[60vh] bg-tint" />}>
      <Photos params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Photos({ params, searchParams }: PageProps<'/dashboard/events/[id]/gallery'>) {
  const { event } = await loadHostEvent((await params).id);
  // Emails and the Overview page link straight to what was reported.
  const isReported = (await searchParams).filter === 'reported';
  const gallery = (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-xl text-ink-soft">
          {event.requireModeration
            ? 'Guests only see what you approve. Starred photos go to the top of their gallery.'
            : 'Starred photos go to the top of the guests’ gallery. Hidden ones disappear from it and from the live screen.'}
        </p>
        <DownloadAll eventId={event.id} />
      </div>
      <HostGallery eventId={event.id} timezone={event.timezone} requireModeration={event.requireModeration} startWith={isReported ? 'reported' : 'all'} />
    </>
  );
  // Approving photos means looking at them, so there is no surprise to keep.
  if (!event.revealAt || isRevealed(event) || event.requireModeration || event.mediaCount === 0 || isReported) return gallery;
  return (
    <Surprise eventId={event.id} count={event.mediaCount} when={formatReveal(event.revealAt, event.timezone)}>
      {gallery}
    </Surprise>
  );
}
