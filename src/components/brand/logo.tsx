import clsx from 'clsx';
import Link from 'next/link';
import { BRAND } from '@/lib/brand';
import { LOGO_PARTS, LOGO_SIZE } from '@/lib/logo';

interface LogoProps {
  href?: string;
  /** Narrow phones keep only the camera, to leave room for buttons beside it. */
  compact?: boolean;
  className?: string;
}

/** Camera and name take the colour of the text, so the logo works on light and dark. */
export function Logo({ href = '/', compact = false, className }: LogoProps) {
  return (
    <Link href={href} aria-label={BRAND.name} className={clsx('inline-flex min-h-11 items-center rounded-card', className)}>
      <svg
        viewBox={`0 0 ${LOGO_SIZE.width} ${LOGO_SIZE.height}`}
        // Too narrow for the whole logo, the box shows its left end: the camera.
        preserveAspectRatio="xMinYMid slice"
        // The drawing has empty space on its left; the margin lines the camera up with the text below.
        className={clsx('-ms-2 h-12 w-[9.417rem] flex-none', compact && 'max-[24rem]:w-[3.15rem]')}
        aria-hidden="true"
      >
        {LOGO_PARTS.map(({ path, color = 'currentColor' }) => (
          <path key={path} d={path} fill={color} />
        ))}
      </svg>
    </Link>
  );
}
