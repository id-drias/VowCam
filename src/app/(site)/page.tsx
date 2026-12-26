import Link from 'next/link';
import { SceneImage } from '@/components/brand/scene';
import { FilmStrip } from '@/components/site/film-strip';
import { HeroCamera } from '@/components/site/hero-camera';
import { SiteFooter } from '@/components/site/footer';
import { SiteHeader } from '@/components/site/header';
import { PassTable } from '@/components/site/passes';
import { buttonClass } from '@/components/ui/button';
import { formatPrice, PLANS } from '@/lib/plans';
import { sceneById } from '@/lib/scenes';

const MODES = [
  {
    name: 'Disposable Mode',
    sleeve: 'bg-amber',
    text: 'Guests shoot blind, like on film. They get a fixed number of shots, a warm film look, and no way to see the results until everything develops.',
    points: ['Live camera only, so nobody uploads old photos', 'You choose 10 to 50 shots per guest', 'Hidden from guests until your reveal time'],
  },
  {
    name: 'Open Hub Mode',
    sleeve: 'bg-blue text-white',
    text: 'Photos show up as they are taken. Guests can also add pictures from their camera roll, short clips, and voice notes for the guestbook.',
    points: ['Camera roll uploads, many at a time', 'Video clips and an audio guestbook', 'Visible right away, or after you approve them'],
  },
];

const QUESTIONS = [
  {
    question: 'Do guests need to install anything?',
    answer:
      'No. They point their phone camera at the QR code and the disposable camera opens in their browser. They can add a name or stay anonymous.',
  },
  {
    question: 'What if the venue has no signal?',
    answer:
      'Every shot is saved on the phone first, then sent when there is a connection. Guests can keep shooting in the cellar and the photos catch up later. The first visit does need signal, so putting the QR code on your invitation helps.',
  },
  {
    question: 'Who can see the photos?',
    answer:
      'People with your QR code or the code printed next to it. Guessing the link is not enough, galleries are kept out of search engines, and you can hide or delete any photo.',
  },
  {
    question: 'Can I change the reveal time later?',
    answer: 'Yes, at any moment before the photos develop. You can also develop everything early with one button.',
  },
  {
    question: 'What do I get at the end?',
    answer: 'Every original file in one ZIP, sorted by the time it was taken, with the guest’s name in the file name.',
  },
];

export default function HomePage() {
  return (
    <>
      <main>
        <section className="on-blue relative isolate overflow-hidden bg-blue text-white">
          <SiteHeader />
          <div className="mx-auto max-w-7xl px-5 pt-8 sm:px-8 sm:pt-12">
            <h1 className="font-display text-[clamp(2.1rem,5.3vw,4.3rem)] leading-[1.04] tracking-[-0.01em]">
              Everyone gets 25 shots.
              <br />
              Nobody sees them till morning.
            </h1>
          </div>
          <div className="mx-auto grid max-w-7xl gap-10 px-5 pt-8 sm:px-8 lg:grid-cols-[minmax(0,26rem)_1fr] lg:gap-16 lg:pt-12">
            <div className="lg:pb-24">
              <p className="text-xl leading-normal">
                Put a QR code on the tables. Guests scan it and a disposable camera opens in their browser, with no app and
                no account. The photos develop together, at the time you choose.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
                <Link href="/dashboard/new" className={buttonClass('amber', 'lg')}>
                  Set up your event
                </Link>
              </div>
              <p className="mt-4">Free for 10 guests and 25 photos. From {formatPrice(PLANS.standard.priceCents)} for the whole day.</p>
            </div>
            <HeroCamera />
          </div>
          <div aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-16 bg-cream sm:h-20" />
        </section>

        <section id="how-it-works" className="scroll-mt-4 pt-14 sm:pt-20">
          <div className="mx-auto max-w-7xl px-5 pb-10 sm:px-8">
            <h2 className="max-w-3xl font-display text-3xl leading-tight sm:text-5xl">Ten minutes of setup, then it runs itself</h2>
          </div>
          <FilmStrip />
        </section>

        <section className="mx-auto max-w-7xl px-5 pt-20 sm:px-8 sm:pt-28">
          <h2 className="max-w-3xl font-display text-3xl leading-tight sm:text-5xl">Two ways to load it</h2>
          <div className="mt-10 grid gap-x-12 gap-y-12 md:grid-cols-2">
            {MODES.map((mode) => (
              <div key={mode.name}>
                <h3 className={`inline-block px-4 py-2.5 font-display text-xl sm:text-2xl ${mode.sleeve}`}>{mode.name}</h3>
                <p className="mt-5 text-lg">{mode.text}</p>
                <ul className="mt-5 divide-y-2 divide-tint-2 border-y-2 border-tint-2">
                  {mode.points.map((point) => (
                    <li key={point} className="py-3">
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-20 bg-tint sm:mt-28">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-20 sm:px-8 lg:grid-cols-2 lg:gap-20">
            <div>
              <h2 className="font-display text-3xl leading-tight sm:text-5xl">Made for barns, cellars and bad signal</h2>
              <p className="mt-6 text-lg">
                Wedding venues are beautiful and the reception is terrible. So every shot is stored on the guest’s phone the
                moment they take it, then sent in the background when there is a connection. Nobody stands in the car park
                waiting for a progress bar.
              </p>
            </div>
            <QueuePreview />
          </div>
        </section>

        <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 pt-20 sm:px-8 sm:pt-28 lg:grid-cols-[1.25fr_1fr] lg:gap-20">
          <div className="relative border-[10px] border-ink bg-ink">
            <div className="grid aspect-video grid-cols-3 gap-[2.5%] overflow-hidden p-[4%]">
              {['dance', 'bouquet', 'dog'].map((id) => (
                <div key={id} className="self-center bg-white p-[5%]">
                  <SceneImage scene={sceneById(id)} />
                </div>
              ))}
            </div>
          </div>
          <div>
            <h2 className="font-display text-3xl leading-tight sm:text-5xl">Put it on the big screen</h2>
            <p className="mt-6 text-lg">
              Open the live screen on any laptop and plug in the projector. New photos join as guests take them, with a QR
              code in the corner for people who missed the table card. If the photos are still developing, the screen counts
              down with everyone in the room.
            </p>
          </div>
        </section>

        <section id="passes" className="mx-auto max-w-7xl scroll-mt-4 px-5 pt-20 sm:px-8 sm:pt-28">
          <h2 className="max-w-3xl font-display text-3xl leading-tight sm:text-5xl">Pay once for the day</h2>
          <p className="mt-5 mb-10 max-w-2xl text-lg">
            No subscription. Start with {PLANS.free.name}, test it with friends, and upgrade the same event when you are ready.
          </p>
          <PassTable
            action={(tier) => (
              <Link
                href={tier === 'free' ? '/dashboard/new' : `/dashboard/new?pass=${tier}`}
                className={buttonClass(tier === 'standard' ? 'primary' : 'outline', 'lg', 'w-full')}
              >
                {tier === 'free' ? 'Start free' : 'Set up your event'}
              </Link>
            )}
          />
        </section>

        <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
            <h2 className="font-display text-3xl leading-tight sm:text-5xl">Before you ask</h2>
            <div className="border-t-2 border-ink">
              {QUESTIONS.map(({ question, answer }) => (
                <details key={question} className="group border-b-2 border-ink">
                  <summary className="flex min-h-16 list-none items-center justify-between gap-6 py-4 text-lg font-bold [&::-webkit-details-marker]:hidden">
                    {question}
                    <svg viewBox="0 0 24 24" className="h-6 w-6 flex-none transition-transform group-open:rotate-45" aria-hidden="true">
                      <path d="M12 4v16M4 12h16" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                    </svg>
                  </summary>
                  <p className="max-w-2xl pb-6 text-lg">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

/** What a guest sees with no signal: shots are safe, and they know it. */
function QueuePreview() {
  const rows = [
    { scene: 'toast', label: 'Saved on this phone', detail: 'Waiting for signal', waiting: true },
    { scene: 'disco', label: 'Saved on this phone', detail: 'Waiting for signal', waiting: true },
    { scene: 'cake', label: 'Sent', detail: 'In the couple’s album', waiting: false },
  ];
  return (
    <div className="mx-auto w-full max-w-md border-2 border-ink bg-white">
      <div className="on-amber flex items-center justify-between bg-amber px-5 py-3.5 font-bold">
        <span>2 photos waiting</span>
        <span>No signal</span>
      </div>
      <ul className="divide-y-2 divide-tint-2">
        {rows.map((row) => (
          <li key={row.scene} className="flex items-center gap-4 px-5 py-4">
            <div className={row.waiting ? 'w-14 flex-none [filter:invert(1)_sepia(.35)]' : 'w-14 flex-none'}>
              <SceneImage scene={sceneById(row.scene)} />
            </div>
            <div className="grow">
              <p className="font-bold">{row.label}</p>
              <p className="text-ink-soft">{row.detail}</p>
            </div>
            <svg viewBox="0 0 24 24" className="h-7 w-7 flex-none" aria-hidden="true" fill="none" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              {row.waiting ? (
                <g className="stroke-ink">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5.5l3.5 2" />
                </g>
              ) : (
                <path d="M4 13 9.5 18.5 20.5 5.5" className="stroke-blue" strokeWidth="3.4" />
              )}
            </svg>
          </li>
        ))}
      </ul>
    </div>
  );
}
