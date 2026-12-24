import clsx from 'clsx';
import Link from 'next/link';
import { BRAND } from '@/lib/brand';

/** A disposable camera from the front, down to three shapes. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect x="2" y="8" width="36" height="26" rx="5" fill="#f0a428" />
      <rect x="7" y="4" width="9" height="6" rx="2" fill="#f0a428" />
      <circle cx="17" cy="21" r="8.5" fill="#13235b" />
      <circle cx="17" cy="21" r="3.6" fill="#ffffff" />
      <rect x="28" y="12" width="7" height="6" rx="1.5" fill="#ffffff" />
    </svg>
  );
}

interface LogoProps {
  href?: string;
  /** Narrow phones keep only the camera, to leave room for buttons beside it. */
  compact?: boolean;
  className?: string;
}

export function Logo({ href = '/', compact = false, className }: LogoProps) {
  return (
    <Link href={href} className={clsx('inline-flex min-h-11 items-center gap-2.5 rounded-card', className)}>
      <LogoMark className="h-9 w-9" />
      <span className={clsx('font-display text-lg leading-none', compact && 'max-[24rem]:sr-only')}>{BRAND.name}</span>
    </Link>
  );
}
