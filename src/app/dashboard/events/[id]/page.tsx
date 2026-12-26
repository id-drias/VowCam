import Link from 'next/link';
import { Suspense } from 'react';
import { Button, buttonClass } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { CopyButton } from '@/components/ui/copy-button';
import { QrCode } from '@/components/ui/qr-code';
import { Limits } from '@/components/host/limits';
import { isRevealed, leftOut } from '@/lib/event-rules';
import { displayUrl, guestUrl } from '@/lib/guest-url';
import { formatDay } from '@/lib/orders';
import { PLANS } from '@/lib/plans';
import { formatReveal } from '@/lib/time';
import { getAppUrl } from '@/server/app-url';
import type { EventRow } from '@/server/db/schema';
import { allowClipsAction, changeGuestCodeAction, revealNowAction, setEventActiveAction } from '@/server/events/actions';
import { loadHostEvent } from '@/server/events/load';
import { getEventStats } from '@/server/events/queries';
import { deletedOn } from '@/server/events/retention';

export default function EventOverviewPage({ params, searchParams }: PageProps<'/dashboard/events/[id]'>) {
  return (
    <Suspense fallback={<div className="h-96 bg-tint" />}>
      <Overview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Overview({ params, searchParams }: PageProps<'/dashboard/events/[id]'>) {
  const { event } = await loadHostEvent((await params).id);
  const isNew = (await searchParams).new === '1';
  const [stats, appUrl, goes] = await Promise.all([getEventStats(event.id), getAppUrl(), deletedOn(event)]);
  const link = guestUrl(appUrl, event);
  const plan = PLANS[event.tier];

  return (
    <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[1fr_20rem]">
      <div>
        {isNew && <NextSteps event={event} link={link} />}
        {stats.reported > 0 && (
          <p role="status" className="on-amber mb-6 bg-amber px-6 py-4">
            <strong>{stats.reported === 1 ? 'Somebody reported a file.' : `${stats.reported} files were reported.`}</strong> Please look soon.{' '}
            <Link href={`/dashboard/events/${event.id}/gallery?filter=reported`} className="font-semibold underline underline-offset-2">
              {stats.reported === 1 ? 'Look at it' : 'Look at them'}
            </Link>
          </p>
        )}

        <dl className="grid grid-cols-2 border-2 border-ink sm:grid-cols-4">
          <Total label="Guests" value={event.guestCount} limit={plan.maxGuests} />
          <Total label="Photos" value={stats.photos} limit={plan.maxMedia} />
          <Total label="Clips and notes" value={stats.videos + stats.audio} />
          <Total label="To approve" value={stats.pendingReview} />
        </dl>
        {event.tier === 'free' && (
          <p className="mt-4">
            This event has the free {plan.name} pass: {plan.maxGuests} guests and {plan.maxMedia} photos.{' '}
            <Link href={`/dashboard/events/${event.id}/pass`} className="font-semibold text-blue underline decoration-2 underline-offset-4">
              Upgrade before the day
            </Link>
          </p>
        )}
        <Limits event={event} />
        <p className="mt-3 text-sm text-ink-soft">
          Online until {formatDay(goes, 'en', 'UTC')}. Then the event is deleted, and we email you before that.
        </p>

        <Reveal event={event} />

        <ClipsOff event={event} />

        <section className="mt-10 border-t-2 border-ink pt-7">
          <h2 className="font-display text-xl">Live screen</h2>
          <p className="mt-2 max-w-xl">
            Open this on the laptop connected to the projector and press F for full screen. It shows a countdown until the
            photos develop, then a slideshow that keeps up with new ones.
          </p>
          <a href={`/e/${event.slug}/live?k=${event.joinCode}`} target="_blank" rel="noreferrer" className={buttonClass('outline', 'md', 'mt-5')}>
            Open the live screen
          </a>
        </section>

        <section className="mt-10 border-t-2 border-ink pt-7">
          <h2 className="font-display text-xl">{event.isActive ? 'The camera is open' : 'The camera is paused'}</h2>
          <p className="mt-2 max-w-xl">
            {event.isActive
              ? 'Guests can take photos. Pause it when the party is over and nothing new can be added. The gallery stays online.'
              : 'Guests can look at the gallery but cannot add anything.'}
          </p>
          <form action={setEventActiveAction.bind(null, event.id, !event.isActive)}>
            <Button type="submit" variant="outline" className="mt-5">
              {event.isActive ? 'Pause the camera' : 'Open the camera again'}
            </Button>
          </form>
        </section>
      </div>

      <aside>
        <div className="border-2 border-ink">
          <QrCode text={link} label={`QR code for ${event.title}`} className="block w-full" />
          <div className="relative border-ink px-5 pt-7 pb-5">
            <span aria-hidden="true" className="perforation perforation-x absolute inset-x-0 -top-1 text-ink" />
            <p className="font-semibold break-words">{displayUrl(appUrl, event.slug)}</p>
            {event.requireJoinCode && (
              <p className="mt-1">
                Code: <span className="font-display tracking-wide">{event.joinCode}</span>
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-3">
              <CopyButton text={link} label="Copy guest link" />
              <Link href={`/dashboard/events/${event.id}/qr`} className={buttonClass('primary')}>
                Print signs
              </Link>
            </div>
            {event.requireJoinCode && (
              <ConfirmButton
                variant="quiet"
                className="mt-3 -mb-2"
                action={changeGuestCodeAction.bind(null, event.id)}
                question="Make a new guest code?"
                detail={
                  <div className="space-y-3">
                    <p>Do this when the link has reached people who were not invited. The signs you have printed stop working, so print new ones.</p>
                    <p>
                      Guests whose photos have arrived stay in, and nothing they sent is lost. Block anyone who should not be there first, under
                      Photos. Everyone else has to scan the new code.
                    </p>
                  </div>
                }
                confirmLabel="Make a new code"
              >
                Make a new code
              </ConfirmButton>
            )}
          </div>
        </div>
        <p className="mt-4 text-sm text-ink-soft">
          Scan it with your own phone to try the camera. Your test shots count as a guest, and you can delete them later.
        </p>
      </aside>
    </div>
  );
}

/** The pass has them, but Disposable Mode takes photos only. Some couples want just that, so this only offers. */
function ClipsOff({ event }: { event: EventRow }) {
  const missing = leftOut(event);
  if (missing.length === 0) return null;
  const what = missing.includes('AUDIO') ? 'Clips and voice notes' : 'Video clips';
  return (
    <section className="mt-10 border-t-2 border-ink pt-7">
      <h2 className="font-display text-xl">{what} are off</h2>
      <p className="mt-2 max-w-xl">Your pass includes them, but in Disposable Mode guests take photos only.</p>
      <ConfirmButton
        variant="outline"
        className="mt-5"
        action={allowClipsAction.bind(null, event.id)}
        question={`Turn on ${what.toLowerCase()}?`}
        detail={
          <p>
            This switches your event to Open Hub Mode, so guests can also add pictures from their camera roll.
            {event.revealAt && ' The time your photos develop stays the same.'}
          </p>
        }
        confirmLabel="Turn on"
      >
        Turn on {what.toLowerCase()}
      </ConfirmButton>
    </section>
  );
}

function Total({ label, value, limit }: { label: string; value: number; limit?: number | null }) {
  return (
    <div className="border-ink px-5 py-4 not-first:border-s-2 max-sm:odd:border-s-0 max-sm:nth-[n+3]:border-t-2">
      <dd className="font-display text-3xl leading-none">
        {value.toLocaleString('en')}
        {limit != null && <span className="font-sans text-base text-ink-soft"> of {limit}</span>}
      </dd>
      <dt className="mt-1.5 text-sm text-ink-soft">{label}</dt>
    </div>
  );
}

function Reveal({ event }: { event: EventRow }) {
  if (!event.revealAt) return null;
  const when = formatReveal(event.revealAt, event.timezone);
  if (isRevealed(event)) {
    return (
      <section className="mt-10 bg-blue px-6 py-6 text-white">
        <h2 className="font-display text-xl">Developed</h2>
        <p className="mt-2">Guests have been able to see the gallery since {when}.</p>
      </section>
    );
  }
  return (
    <section className="on-amber mt-10 bg-amber px-6 py-6">
      <h2 className="font-display text-xl">Still developing</h2>
      <p className="mt-2 max-w-xl">Guests see a countdown until {when}. The gallery then opens for everyone at once.</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <ConfirmButton
          variant="outline"
          action={revealNowAction.bind(null, event.id)}
          question="Develop everything now?"
          detail={<p>The gallery opens for every guest right away. You cannot hide it behind the countdown again without setting a new time.</p>}
          confirmLabel="Develop now"
        >
          Develop now
        </ConfirmButton>
        <Link href={`/dashboard/events/${event.id}/settings`} className={buttonClass('quiet', 'md', 'text-ink! hover:text-ink!')}>
          Change the time
        </Link>
      </div>
    </section>
  );
}

function NextSteps({ event, link }: { event: EventRow; link: string }) {
  const steps = [
    { title: 'Try it yourself', text: 'Scan the code with your phone and take a few shots.', href: link, external: true, action: 'Open the camera' },
    { title: 'Print the signs', text: 'Cards for the tables and a sign for the door, with your names on them.', href: `/dashboard/events/${event.id}/qr`, action: 'Choose a sign' },
    { title: 'Pick a pass', text: `${PLANS.free.name}, the free one, covers ${PLANS.free.maxGuests} guests. Upgrade any time before the day.`, href: `/dashboard/events/${event.id}/pass`, action: 'See passes' },
  ];
  return (
    <section className="mb-10 bg-tint px-6 py-7 sm:px-8">
      <h2 className="font-display text-2xl">Your camera is loaded</h2>
      <ol className="mt-5 space-y-5">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-4">
            <span className="font-display text-2xl leading-none text-blue">{index + 1}</span>
            <div>
              <h3 className="font-bold">{step.title}</h3>
              <p>{step.text}</p>
              {step.external ? (
                <a href={step.href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-blue underline decoration-2 underline-offset-4">
                  {step.action}
                </a>
              ) : (
                <Link href={step.href} className="inline-flex min-h-11 items-center font-semibold text-blue underline decoration-2 underline-offset-4">
                  {step.action}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
