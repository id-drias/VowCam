'use client';

import clsx from 'clsx';
import { Maximize, Pause, Play } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { slideTime, type Slide } from '@/client/live/playlist';
import { useLiveShow } from '@/client/live/use-live-show';
import { useBrowserFact } from '@/client/use-browser-fact';
import { useNow } from '@/client/use-now';
import { useWakeLock } from '@/client/use-wake-lock';
import { Countdown } from '@/components/media/countdown';
import { QrCode } from '@/components/ui/qr-code';
import { GUEST_STRINGS, type GuestStrings } from '@/i18n/guest';
import { directionOf, type Locale } from '@/i18n/locales';
import { textOn } from '@/lib/color';
import type { GuestEventView } from '@/lib/guest-view';
import { isRevealed } from '@/lib/event-rules';
import { formatReveal } from '@/lib/time';
import { SlideView } from './slide-view';

export interface LiveScreenProps {
  event: GuestEventView;
  accessKey: string | null;
  /** What the QR code says. */
  link: string;
  serverTime: string;
  locale: Locale;
  formatTag: string;
}

/** How long to wait for a slow picture before moving on anyway. */
const PATIENCE_MS = 4_000;

/** What the projector shows: a countdown until the photos develop, then a slideshow that keeps up with the party. */
export function LiveScreen({ event, accessKey, link, serverTime, locale, formatTag }: LiveScreenProps) {
  const t = GUEST_STRINGS[locale];
  const router = useRouter();
  // The hosts changed the guest code. On their own laptop the page comes back with the new one, still in full screen.
  // Anywhere else it asks for it.
  const renew = useCallback(() => router.refresh(), [router]);
  const show = useLiveShow(
    event.slug,
    accessKey,
    {
      locked: !isRevealed(event, new Date(serverTime)),
      revealAt: event.revealAt,
      isActive: event.isActive,
      mediaCount: event.mediaCount,
    },
    renew,
  );
  const { paused, idle, togglePause } = useRemoteControl(show.advance);
  useWakeLock();

  const revealAt = show.event.locked ? show.event.revealAt : null;
  const style = { '--sleeve': event.accentColor, '--print': textOn(event.accentColor) } as CSSProperties;
  return (
    <main
      dir={directionOf(locale)}
      lang={locale}
      style={style}
      className={clsx('fixed inset-0 overflow-hidden bg-black text-white select-none', idle && 'cursor-none')}
    >
      <h1 className="sr-only">{event.title}</h1>
      {revealAt ? (
        <Waiting event={event} show={show} revealAt={revealAt} link={link} serverTime={serverTime} formatTag={formatTag} t={t} />
      ) : (
        <Slideshow show={show} title={event.title} link={link} paused={paused} t={t} />
      )}
      {/* A countdown has nothing to pause. */}
      <Remote visible={!idle || (paused && !revealAt)} paused={paused} onPause={revealAt ? undefined : togglePause} t={t} />
    </main>
  );
}

interface RemoteProps {
  visible: boolean;
  paused: boolean;
  onPause?: () => void;
  t: GuestStrings;
}

/** Comes up when somebody moves the mouse or taps the screen, and goes away again by itself. */
function Remote({ visible, paused, onPause, t }: RemoteProps) {
  // iPhones have no full screen for web pages.
  const canFillScreen = useBrowserFact(() => document.fullscreenEnabled === true, false);
  const button = 'flex min-h-12 items-center gap-2 bg-ink px-3.5 font-semibold hover:bg-blue sm:px-5 sm:text-lg -outline-offset-3!';
  return (
    <div
      className={clsx(
        'absolute inset-x-[2vh] bottom-[2.5vh] mx-auto flex w-fit gap-0.5 overflow-hidden rounded-card transition-opacity duration-500 portrait:ms-0',
        visible ? 'opacity-100' : 'pointer-events-none opacity-0',
      )}
    >
      {canFillScreen && (
        <button type="button" className={button} aria-keyshortcuts="F" onClick={toggleFullScreen}>
          <Maximize size={20} aria-hidden="true" />
          {t.liveFullScreen}
        </button>
      )}
      {onPause && (
        <button type="button" className={button} aria-keyshortcuts="Space" onClick={onPause}>
          {paused ? <Play size={20} aria-hidden="true" /> : <Pause size={20} aria-hidden="true" />}
          {paused ? t.livePlay : t.livePause}
        </button>
      )}
    </div>
  );
}

interface ShowProps {
  show: ReturnType<typeof useLiveShow>;
  link: string;
  t: GuestStrings;
}

function Slideshow({ show, title, link, paused, t }: ShowProps & { title: string; paused: boolean }) {
  const { previous, current, upcoming, advance } = show;
  const [ready, setReady] = useState<ReadonlySet<string>>(new Set());
  const [isDue, setIsDue] = useState<string | null>(null);
  const currentId = current?.id;
  const nextIsReady = upcoming !== null && (upcoming.items.length === 0 || ready.has(upcoming.id));
  /** By slide, so a clip that failed when the connection dropped gets another chance next time round. */
  const [unplayable, setUnplayable] = useState<ReadonlySet<string>>(new Set());
  const showFor = current ? slideTime(current, unplayable.has(current.id)) : 0;

  const markReady = useCallback((id: string) => setReady((before) => new Set([...[...before].slice(-8), id])), []);
  const markUnplayable = useCallback((id: string) => setUnplayable((before) => new Set([...[...before].slice(-8), id])), []);
  const finishVideo = useCallback(() => setIsDue(currentId ?? null), [currentId]);

  useEffect(() => {
    if (paused || !currentId) return;
    const timer = setTimeout(() => setIsDue(currentId), showFor);
    return () => clearTimeout(timer);
  }, [currentId, paused, showFor]);

  useEffect(() => {
    if (paused || isDue !== currentId || !currentId) return;
    const timer = setTimeout(advance, nextIsReady ? 0 : PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [advance, currentId, isDue, nextIsReady, paused]);

  const layers: { slide: Slide; role: 'leaving' | 'showing' | 'waiting' }[] = [
    ...(previous ? [{ slide: previous, role: 'leaving' as const }] : []),
    ...(current ? [{ slide: current, role: 'showing' as const }] : []),
    ...(upcoming ? [{ slide: upcoming, role: 'waiting' as const }] : []),
  ];
  return (
    <>
      {layers.map(({ slide, role }) =>
        slide.items.length > 0 ? (
          <SlideView
            key={slide.id}
            slide={slide}
            role={role}
            paused={paused}
            isUnplayable={unplayable.has(slide.id)}
            onReady={markReady}
            onVideoEnd={finishVideo}
            onUnplayable={markUnplayable}
          />
        ) : (
          <div
            key={slide.id}
            className={clsx(
              'absolute inset-0 flex items-center justify-center gap-[6vw] px-[6vw] transition-opacity duration-900 portrait:flex-col portrait:text-center',
              role === 'showing' ? 'opacity-100' : 'opacity-0',
            )}
            style={{ background: 'var(--sleeve)', color: 'var(--print)' }}
          >
            <div className="max-w-[45vw] portrait:max-w-full">
              <p className="font-display text-[5vw] leading-[1.05] break-words portrait:text-[10vw]" dir="auto">
                {title}
              </p>
              <p className="mt-[2.5vh] text-[2.6vw] leading-tight font-semibold portrait:text-[5vw]">{t.liveScan}</p>
            </div>
            <QrCode text={link} label={t.liveScan} className="h-[68vh] max-h-[40vw] flex-none portrait:h-[80vw] portrait:max-h-[60vh]" />
          </div>
        ),
      )}
      {show.event.isActive && current && current.items.length > 0 && (
        <QrCode text={link} label={t.liveScan} className="absolute end-[2vh] bottom-[2vh] h-[11vh] rounded-print opacity-90" />
      )}
    </>
  );
}

interface WaitingProps extends ShowProps {
  event: GuestEventView;
  revealAt: string;
  serverTime: string;
  formatTag: string;
}

/** The countdown, big enough for the back of the room, next to a code people can scan from their table. */
function Waiting({ event, show, revealAt, link, serverTime, formatTag, t }: WaitingProps) {
  const now = useNow(show.clockOffset, serverTime);
  const remaining = new Date(revealAt).getTime() - now;
  const isDue = remaining <= 0;
  const { check } = show;
  const when = t.unlocks(formatReveal(revealAt, event.timezone, formatTag));

  useEffect(() => {
    if (isDue) check();
  }, [check, isDue]);

  return (
    <div className="flex h-full flex-col justify-between bg-amber text-ink">
      <div className="flex items-start justify-between gap-[4vw] px-[4vw] pt-[6vh] portrait:flex-col portrait:items-center portrait:text-center">
        <div className="min-w-0">
          <p className="font-display text-[5.4vw] leading-[1.04] break-words portrait:text-[10vw]" dir="auto">
            {event.title}
          </p>
          <p className="mt-[2vh] text-[2.3vw] leading-tight font-semibold portrait:text-[4.6vw]">{when}</p>
        </div>
        {show.event.isActive && (
          <div className="flex-none text-center">
            <QrCode text={link} label={t.liveScan} className="mx-auto h-[34vh] portrait:max-h-[64vw]" />
            <p className="mt-[1.2vh] text-[1.5vw] font-semibold portrait:text-[4vw]">{t.liveScan}</p>
          </div>
        )}
      </div>
      <Countdown
        remaining={remaining}
        labels={{ days: t.days, hours: t.hours, minutes: t.minutes, seconds: t.seconds }}
        description={when}
        hole="#f0a428"
        size="room"
      />
      <p className="px-[4vw] pb-[5vh] text-[2.3vw] font-semibold portrait:pb-[12vh] portrait:text-center portrait:text-[4.6vw]" aria-live="polite">
        {t.inTheTank(show.event.mediaCount)}
      </p>
    </div>
  );
}

const HINT_MS = 5_000;

/** F for full screen, space to pause, right arrow to skip. The cursor and the buttons hide when nobody touches the laptop. */
function useRemoteControl(advance: () => void): { paused: boolean; idle: boolean; togglePause: () => void } {
  const [paused, setPaused] = useState(false);
  const [idle, setIdle] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const togglePause = useCallback(() => setPaused((before) => !before), []);

  useEffect(() => {
    const onButton = (event: Event) => event.target instanceof Element && event.target.closest('button') !== null;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setIdle(true), HINT_MS);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      wake();
      if (event.key === 'f' || event.key === 'F') toggleFullScreen();
      else if (event.key === 'ArrowRight') advance();
      else if (event.key === ' ' && !onButton(event)) {
        event.preventDefault();
        togglePause();
      }
    };
    const onDoubleClick = (event: MouseEvent) => {
      if (!onButton(event)) toggleFullScreen();
    };
    timer.current = setTimeout(() => setIdle(true), HINT_MS);
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('dblclick', onDoubleClick);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('dblclick', onDoubleClick);
    };
  }, [advance, togglePause]);

  return { paused, idle, togglePause };
}

function toggleFullScreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => {});
}
