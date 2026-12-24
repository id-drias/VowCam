import Link from 'next/link';
import { LogoMark } from '@/components/brand/logo';
import { buttonClass } from '@/components/ui/button';
import { BRAND } from '@/lib/brand';

export function SiteHeader() {
  return (
    <header className="relative z-20 mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
      <Link href="/" className="inline-flex min-h-11 items-center gap-2.5 rounded-card">
        <LogoMark className="h-9 w-9" />
        <span className="font-display text-lg leading-none">{BRAND.name}</span>
      </Link>
      <nav aria-label="Main" className="flex items-center gap-1 text-base font-semibold sm:gap-2">
        <a href="#how-it-works" className="hidden min-h-11 items-center rounded-card px-3 hover:underline md:inline-flex">
          How it works
        </a>
        <a href="#passes" className="hidden min-h-11 items-center rounded-card px-3 hover:underline sm:inline-flex">
          Prices
        </a>
        <Link href="/sign-in" className={buttonClass('outline', 'md', 'border-white! bg-transparent! text-white! hover:bg-white! hover:text-ink!')}>
          Sign in
        </Link>
      </nav>
    </header>
  );
}
