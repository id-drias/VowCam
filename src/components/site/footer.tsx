import Link from 'next/link';
import { LogoMark } from '@/components/brand/logo';
import { BRAND } from '@/lib/brand';

export function SiteFooter() {
  return (
    <footer className="on-amber bg-amber">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-10 gap-y-6 px-5 py-10 sm:px-8">
        <div className="flex items-center gap-3">
          <span className="rounded-card bg-white p-1.5">
            <LogoMark className="h-8 w-8" />
          </span>
          <span className="font-display text-lg">{BRAND.name}</span>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-7 gap-y-2 font-semibold">
          <Link href="/privacy" className="inline-flex min-h-11 items-center hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="inline-flex min-h-11 items-center hover:underline">
            Terms
          </Link>
          <a href={`mailto:${BRAND.supportEmail}`} className="inline-flex min-h-11 items-center hover:underline">
            {BRAND.supportEmail}
          </a>
        </nav>
      </div>
    </footer>
  );
}
