'use client';

import { useGuestContext } from '../context';

/** The little window on top of the camera. The number rolls over like a printed dial. */
export function ExposureCounter({ left, total, taken }: { left: number | null; total: number | null; taken: number }) {
  const { t } = useGuestContext();
  const value = left ?? taken;
  return (
    <div className="flex flex-none items-center gap-2 rounded-card border-2 border-ink bg-white py-1 ps-2.5 pe-3 text-ink">
      <span className="relative block h-8 min-w-9 overflow-hidden text-center font-display text-2xl leading-8 tabular-nums">
        <span key={value} className="counter-roll block">
          {value}
        </span>
      </span>
      <span className="text-sm leading-tight font-semibold">{total === null ? t.shotsTaken(taken) : t.ofLeft(total)}</span>
    </div>
  );
}

/** Ridges of the thumb wheel, peeking out of the body. They travel while the film winds on. */
export function ThumbWheel({ turns }: { turns: number }) {
  return (
    <div aria-hidden="true" className="h-3 w-28 overflow-hidden rounded-t-card bg-ink">
      <div
        key={turns}
        className={turns > 0 ? 'wheel-turn h-full w-[200%]' : 'h-full w-[200%]'}
        style={{ background: 'repeating-linear-gradient(90deg, #8db8f5 0 3px, transparent 3px 9px)' }}
      />
    </div>
  );
}
