'use client';

import { useEffect, useState } from 'react';
import { useNow } from '@/client/use-now';
import { Countdown } from '@/components/media/countdown';
import { Button, buttonClass } from '@/components/ui/button';
import { formatReveal } from '@/lib/time';
import { calendarHref } from '../camera/messages';
import { useGuestContext } from '../context';
import { QueueStatus } from '../queue-status';
import { GalleryBar } from './gallery-bar';

const LOOK_AGAIN_MS = 30_000;

interface DevelopingProps {
  revealAt: string;
  joined: boolean;
  onCamera: () => void;
  /** The countdown reached zero. */
  onDeveloped: () => void;
}

/** Before the reveal: how long to go, how many photos are in there, and what is left on your own roll. */
export function Developing({ revealAt, joined, onCamera, onDeveloped }: DevelopingProps) {
  const { guest, t, formatTag, serverTime } = useGuestContext();
  const { event, refresh } = guest;
  const now = useNow(guest.clockOffset, serverTime);
  const remaining = new Date(revealAt).getTime() - now;
  const isDue = remaining <= 0;
  const when = formatReveal(revealAt, event.timezone, formatTag);

  useEffect(() => {
    if (!isDue) return;
    // A room full of phones reaches zero together. A short random wait spreads them out.
    const timer = setTimeout(onDeveloped, Math.random() * 1500);
    return () => clearTimeout(timer);
  }, [isDue, onDeveloped]);

  // The number of photos grows, and the hosts may move the time.
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === 'visible' && void refresh(), LOOK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  return (
    <main className="on-amber min-h-dvh bg-amber pb-[max(2rem,env(safe-area-inset-bottom))]">
      <GalleryBar joined={joined} onCamera={onCamera} tone="amber" />
      <div className="mx-auto max-w-lg px-5 pt-8 pb-7">
        <h1 className="font-display text-4xl leading-[1.05]">{t.developingTitle}</h1>
        <p className="mt-3 text-xl leading-snug font-semibold">{t.unlocks(when)}</p>
      </div>

      <Countdown
        remaining={remaining}
        labels={{ days: t.days, hours: t.hours, minutes: t.minutes, seconds: t.seconds }}
        description={t.unlocks(when)}
        hole="#f0a428"
      />

      <div className="mx-auto max-w-lg px-5 pt-6">
        <p className="text-lg" aria-live="polite">
          {t.inTheTank(event.mediaCount)}
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <a href={calendarHref(event.slug, guest.accessKey)} className={buttonClass('outline')}>
            {t.remindMe}
          </a>
          <InviteButton />
        </div>
        {joined && <OwnRoll />}
        <div className="mt-4">
          <QueueStatus />
        </div>
      </div>
    </main>
  );
}

/** The guest's own film: a numbered frame for every shot, dark once it has been taken. */
function OwnRoll() {
  const { guest, t } = useGuestContext();
  const { shotLimit } = guest.event;
  // Rows of at most ten, as even as they can be.
  const perRow = shotLimit === null ? 0 : Math.ceil(shotLimit / Math.ceil(shotLimit / 10));
  return (
    <section className="mt-9 border-t-2 border-ink pt-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-display text-xl">{t.yourRoll}</h2>
        <p className="font-semibold">
          {shotLimit === null ? `${guest.used} ${t.shotsTaken(guest.used)}` : t.shotsLeftLabel(guest.left ?? 0, shotLimit)}
        </p>
      </div>
      {shotLimit !== null && (
        <ol className="mt-4 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))` }} aria-hidden="true">
          {Array.from({ length: shotLimit }, (_, index) => (
            <li
              key={index}
              className={`grid aspect-[3/4] place-items-end rounded-print border-2 border-ink p-0.5 text-[0.6875rem] leading-none font-semibold ${
                index < guest.used ? 'bg-ink text-amber' : ''
              }`}
            >
              {index + 1}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Opens the phone's share menu, or copies the link where there is none. */
export function InviteButton() {
  const { guest, t } = useGuestContext();
  const [copied, setCopied] = useState(false);

  async function invite() {
    const { slug, title } = guest.event;
    const url = `${window.location.origin}/e/${slug}${guest.accessKey ? `?k=${guest.accessKey}` : ''}`;
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(t.inviteGuest, url);
    }
  }

  return (
    <Button variant="outline" onClick={() => void invite()}>
      <span aria-live="polite">{copied ? t.linkCopied : t.inviteGuest}</span>
    </Button>
  );
}
