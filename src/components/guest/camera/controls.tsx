'use client';

import clsx from 'clsx';
import type { ReactNode } from 'react';

/** Bright-line corners, the only thing you see through a real viewfinder. */
export function FinderFrame() {
  return (
    <svg
      viewBox="0 0 300 400"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      <path
        d="M16 44V16h28M256 16h28v28M284 356v28h-28M44 384H16v-28"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.85"
        strokeWidth="2.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

interface FinderToggleProps {
  label: string;
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}

export function FinderToggle({ label, on, onClick, children }: FinderToggleProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
      className={clsx(
        'grid h-11 w-11 flex-none place-items-center rounded-full bg-ink/75 [&>svg]:h-5 [&>svg]:w-5',
        on ? 'text-amber' : 'text-white',
      )}
    >
      {children}
    </button>
  );
}

interface ModeButtonProps {
  icon: ReactNode;
  label: string;
  /** The whole sentence, where the label is cut short to fit. */
  description?: string;
  /** Leave out for a button that does something once instead of switching the camera over. */
  pressed?: boolean;
  disabled: boolean;
  onClick: () => void;
}

/** One of up to four equal parts above the shutter. Narrow phones drop the icons and keep the words. */
export function ModeButton({ icon, label, description, pressed, disabled, onClick }: ModeButtonProps) {
  return (
    <button
      type="button"
      aria-label={description}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        'flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-card px-1 font-semibold whitespace-nowrap disabled:opacity-50',
        pressed && 'bg-ink text-white',
        pressed === undefined && 'underline decoration-2 underline-offset-4',
      )}
    >
      <span className="@max-[21.5rem]:hidden" aria-hidden="true">
        {icon}
      </span>
      {label}
    </button>
  );
}

interface BodyButtonProps {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

export function BodyButton({ label, onClick, disabled, className, children }: BodyButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'flex min-w-16 flex-col items-center gap-1 rounded-card text-sm leading-tight font-semibold disabled:opacity-40',
        className,
      )}
    >
      <span className="grid h-12 w-12 place-items-center rounded-full bg-ink text-white [&>svg]:h-[1.35rem] [&>svg]:w-[1.35rem]">
        {children}
      </span>
      <span className="max-w-24 text-center">{label}</span>
    </button>
  );
}

interface ShutterButtonProps {
  label: string;
  recording: boolean;
  disabled: boolean;
  onPress: () => void;
}

/** Red plastic on a black ring, so it stands out whatever colour the hosts picked. */
export function ShutterButton({ label, recording, disabled, onPress }: ShutterButtonProps) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={label}
      aria-disabled={disabled}
      className="group grid h-[5.25rem] w-[5.25rem] place-items-center rounded-full bg-ink outline-offset-4! aria-disabled:opacity-60"
    >
      <span
        className={clsx(
          'block transition-all duration-100 group-active:scale-90',
          recording ? 'h-8 w-8 rounded-card bg-white' : 'h-[4.1rem] w-[4.1rem] rounded-full border-4 border-white bg-red',
        )}
      />
    </button>
  );
}
