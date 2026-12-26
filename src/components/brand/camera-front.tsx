import clsx from 'clsx';
import type { CSSProperties } from 'react';
import { textOn } from '@/lib/color';

interface CameraFrontProps {
  title: string;
  /** Printed small under the title, like the exposure count on a real sleeve. */
  note?: string;
  sleeve: string;
  /** Number in the counter window on top. */
  counter?: string;
  pressed?: boolean;
  className?: string;
}

function titleSize(title: string): string {
  const longestWord = Math.max(...title.split(/\s+/).map((word) => word.length));
  const byWord = 40 / Math.max(longestWord, 4);
  const byLength = title.length <= 14 ? 7.4 : title.length <= 26 ? 6 : title.length <= 44 ? 4.8 : 3.8;
  return `${Math.min(byWord, byLength).toFixed(2)}cqw`;
}

/**
 * The couple's own disposable camera. Built from HTML so any name, in any
 * script, wraps and scales with the sleeve.
 */
export function CameraFront({ title, note, sleeve, counter, pressed = false, className }: CameraFrontProps) {
  const print = textOn(sleeve);
  const style = { '--sleeve': sleeve, '--print': print } as CSSProperties;

  return (
    <div className={clsx('film-theme @container relative aspect-[640/408] w-full select-none', className)} style={style}>
      {/* Plastic body, shutter and thumb wheel */}
      <svg viewBox="0 0 640 408" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <g className="transition-transform duration-75" style={{ transform: pressed ? 'translateY(11px)' : undefined }}>
          <rect x="92" y="14" width="84" height="40" rx="11" fill="#d93a24" />
          <rect x="102" y="20" width="64" height="7" rx="3.5" fill="#ffffff" opacity="0.5" />
        </g>
        <rect x="60" y="34" width="250" height="60" rx="16" fill="#13235b" />
        <g fill="#13235b">
          <rect x="474" y="36" width="116" height="50" rx="10" />
        </g>
        <g stroke="#8db8f5" strokeWidth="5" strokeLinecap="round">
          {Array.from({ length: 9 }, (_, i) => (
            <path key={i} d={`M${486 + i * 11.5} 43v22`} />
          ))}
        </g>
        <rect x="8" y="58" width="624" height="342" rx="42" fill="#13235b" />
      </svg>

      {/* Printed cardboard sleeve */}
      <div
        className="absolute inset-x-[1.25%] top-[24.5%] bottom-[10.5%] overflow-hidden"
        style={{ background: 'var(--sleeve)', color: 'var(--print)' }}
      >
        <svg viewBox="0 0 624 265" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <path d="M0 265 214 0h70L70 265Z" fill="currentColor" opacity="0.13" />
          <path d="M92 265 306 0h26L118 265Z" fill="currentColor" opacity="0.13" />
        </svg>
        <div className="absolute inset-y-0 start-[4%] flex w-[35%] flex-col justify-between py-[4%] text-start">
          <p
            className="font-display leading-[1.02] break-words hyphens-auto"
            style={{ fontSize: titleSize(title || ' ') }}
            dir="auto"
          >
            {title}
          </p>
          {note && (
            <p className="font-semibold leading-tight" style={{ fontSize: '2.9cqw' }} dir="auto">
              {note}
            </p>
          )}
        </div>
      </div>

      {/* Lens, finder and flash sit proud of the cardboard */}
      <svg viewBox="0 0 640 408" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <rect x="292" y="66" width="104" height="62" rx="10" fill="#0b1640" />
        <rect x="304" y="77" width="80" height="40" rx="5" fill="#8db8f5" />
        <path d="M312 109 336 85h17l-24 24Z" fill="#ffffff" opacity="0.75" />
        <circle cx="344" cy="236" r="99" fill="#13235b" />
        <circle cx="344" cy="236" r="83" fill="none" stroke="#ffffff" strokeWidth="3" opacity="0.55" />
        <circle cx="344" cy="236" r="64" fill="#0b1640" />
        <circle cx="344" cy="236" r="45" fill="#0f5bd7" />
        <circle cx="344" cy="236" r="23" fill="#0b1640" />
        <path d="M309 217a42 42 0 0 1 25-22" stroke="#ffffff" strokeWidth="8" strokeLinecap="round" fill="none" />
        <circle cx="365" cy="256" r="6" fill="#ffffff" opacity="0.75" />
        <rect x="462" y="114" width="142" height="92" rx="12" fill="#13235b" />
        <rect x="471" y="123" width="124" height="74" rx="6" fill="#ffffff" />
        <g stroke="#cfdff8" strokeWidth="4">
          {Array.from({ length: 11 }, (_, i) => (
            <path key={i} d={`M${482 + i * 10.4} 123v74`} />
          ))}
        </g>
        <circle cx="586" cy="232" r="9" fill="#f0a428" stroke="#13235b" strokeWidth="5" />
      </svg>

      {counter !== undefined && (
        <div
          className="absolute top-[10.4%] left-[33.2%] flex h-[7.6%] w-[11%] items-center justify-center rounded-[1cqw] bg-white font-display text-ink tabular-nums"
          style={{ fontSize: '3.7cqw', lineHeight: 1 }}
        >
          {counter}
        </div>
      )}
    </div>
  );
}
