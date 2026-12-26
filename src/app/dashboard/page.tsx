import clsx from 'clsx';
import Link from 'next/link';
import { Suspense } from 'react';
import { CameraFront } from '@/components/brand/camera-front';
import { buttonClass } from '@/components/ui/button';
import { textOn } from '@/lib/color';
import { eventStatus } from '@/lib/event-status';
import { limitsNear, type Limit } from '@/lib/limits';
import { formatEventDate } from '@/lib/time';
import { requireHost } from '@/server/auth/session';
import type { EventRow } from '@/server/db/schema';
import { listHostEvents } from '@/server/events/queries';

export default function DashboardPage() {
  return (
    <>
      <h1 className="font-display text-3xl sm:text-4xl">Your events</h1>
      <Suspense fallback={<EnvelopeSkeleton />}>
        <EventList />
      </Suspense>
    </>
  );
}

async function EventList() {
  const host = await requireHost();
  const events = await listHostEvents(host.id);
  if (events.length === 0) return <EmptyState />;
  const now = new Date();
  return (
    <ul className="mt-8 space-y-5">
      {events.map((event) => (
        <li key={event.id}>
          <Envelope event={event} now={now} />
        </li>
      ))}
    </ul>
  );
}

/** One event as a photo-lab envelope: sleeve colour, names, and a stub with the running totals. */
function Envelope({ event, now }: { event: EventRow; now: Date }) {
  const status = eventStatus(event, now);
  const limits = limitsNear(event);
  return (
    <Link
      href={`/dashboard/events/${event.id}`}
      className="group grid border-2 border-ink bg-white transition-transform duration-100 hover:-translate-y-0.5 sm:grid-cols-[7.5rem_1fr_auto]"
    >
      <div
        className="flex items-baseline gap-3 px-5 py-3 sm:flex-col sm:items-start sm:justify-center sm:gap-0"
        style={{ background: event.accentColor, color: textOn(event.accentColor) }}
      >
        <span className="font-display text-3xl leading-none sm:text-5xl">
          {formatEventDate(event.eventDate, 'en', { day: 'numeric' })}
        </span>
        <span className="font-semibold sm:mt-1.5">{formatEventDate(event.eventDate, 'en', { month: 'short', year: 'numeric' })}</span>
      </div>
      <div className="min-w-0 px-5 py-5 sm:px-7">
        <h2 className="font-display text-xl leading-tight break-words group-hover:underline sm:text-2xl" dir="auto">
          {event.title}
        </h2>
        <p className="mt-2 flex items-center gap-2">
          <span
            className={clsx(
              'h-3 w-3 flex-none rounded-full border-2 border-ink',
              status.stage === 'developing' && 'bg-amber',
              status.stage === 'developed' && 'bg-blue',
              status.stage === 'paused' && 'bg-white',
              status.stage === 'upcoming' && 'bg-tint-2',
            )}
            aria-hidden="true"
          />
          {status.label}
        </p>
        {limits.length > 0 && <p className="mt-1 font-semibold">{fullness(limits)}</p>}
      </div>
      <div className="relative flex items-center">
        <span aria-hidden="true" className="perforation perforation-y absolute inset-y-0 start-0 hidden text-ink sm:block" />
        <span aria-hidden="true" className="perforation perforation-x absolute inset-x-0 top-0 text-ink sm:hidden" />
        <dl className="flex grow gap-8 px-5 py-4 sm:ps-9 sm:pe-8">
          <div>
            <dd className="font-display text-2xl">{event.mediaCount}</dd>
            <dt className="text-sm text-ink-soft">{event.mediaCount === 1 ? 'photo' : 'photos'}</dt>
          </div>
          <div>
            <dd className="font-display text-2xl">{event.guestCount}</dd>
            <dt className="text-sm text-ink-soft">{event.guestCount === 1 ? 'guest' : 'guests'}</dt>
          </div>
        </dl>
      </div>
    </Link>
  );
}

function fullness(limits: Limit[]): string {
  const full = limits.filter((limit) => limit.isFull);
  if (full.length === 0) return 'Almost full';
  return full.every((limit) => limit.kind === 'guests') ? 'Full: nobody new can add photos' : 'Full: new photos have to wait';
}

function EmptyState() {
  return (
    <div className="on-amber mt-8 grid items-center gap-10 bg-amber px-6 py-12 sm:px-12 md:grid-cols-2">
      <div>
        <h2 className="font-display text-2xl sm:text-3xl">Load your first camera</h2>
        <p className="mt-4 max-w-md text-lg">
          Fill in the names and the date, pick how many shots everyone gets, and you will have a QR code to try with your
          phone in a couple of minutes.
        </p>
        <Link href="/dashboard/new" className={buttonClass('primary', 'lg', 'mt-7')}>
          Set up an event
        </Link>
      </div>
      <CameraFront title="Your names here" note="25 shots each" sleeve="#ffffff" counter="25" />
    </div>
  );
}

function EnvelopeSkeleton() {
  return (
    <div className="mt-8 space-y-5" aria-hidden="true">
      {[0, 1].map((row) => (
        <div key={row} className="h-32 border-2 border-tint-2 bg-tint" />
      ))}
    </div>
  );
}
