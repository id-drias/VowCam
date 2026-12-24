'use client';

import clsx from 'clsx';
import { FilmBand } from '@/components/brand/film-frames';

export interface CountdownLabels {
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
}

interface CountdownProps {
  /** Milliseconds until the photos develop. */
  remaining: number;
  labels: CountdownLabels;
  /** Spoken instead of the ticking numbers. */
  description: string;
  hole: string;
  size?: 'phone' | 'room';
}

/** Days, hours, minutes and seconds as four frames on a strip of film. */
export function Countdown({ remaining, labels, description, hole, size = 'phone' }: CountdownProps) {
  const total = Math.max(0, Math.ceil(remaining / 1000));
  const days = Math.floor(total / 86_400);
  const frames = [
    ...(days > 0 ? [{ value: String(days), label: labels.days }] : []),
    { value: pad(Math.floor((total % 86_400) / 3600)), label: labels.hours },
    { value: pad(Math.floor((total % 3600) / 60)), label: labels.minutes },
    { value: pad(total % 60), label: labels.seconds },
  ];
  return (
    <FilmBand hole={hole}>
      <p className="sr-only">{description}</p>
      {/* Numbers run left to right in every language we have. */}
      <div
        aria-hidden="true"
        dir="ltr"
        className={clsx('mx-auto flex justify-center', size === 'room' ? 'max-w-[90vw] gap-[1.5vw]' : 'max-w-lg gap-2 px-5')}
      >
        {frames.map((frame) => (
          <div
            key={frame.label}
            className={clsx(
              'min-w-0 flex-1 overflow-hidden rounded-print bg-[#1c1310] text-center text-amber',
              size === 'room' ? 'py-[2.2vw]' : 'py-4',
            )}
          >
            <span
              className={clsx(
                'block overflow-hidden font-display leading-none tabular-nums',
                size === 'room' ? 'text-[8.5vw]' : 'text-[clamp(1.75rem,8.6vw,2.75rem)]',
              )}
            >
              {/* Seconds just change. Rolling them every time would never let the eye rest. */}
              <span key={frame.value} className={clsx('block', frame.label !== labels.seconds && 'counter-roll')}>
                {frame.value}
              </span>
            </span>
            <span className={clsx('block font-semibold', size === 'room' ? 'mt-[0.8vw] text-[1.7vw] portrait:text-[3vw]' : 'mt-1.5 text-sm')} dir="auto">
              {frame.label}
            </span>
          </div>
        ))}
      </div>
    </FilmBand>
  );
}

const pad = (value: number) => String(value).padStart(2, '0');
