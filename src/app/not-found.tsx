import type { Metadata } from 'next';
import Link from 'next/link';
import { PlainPage } from '@/components/site/plain-page';
import { buttonClass } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Page not found', robots: { index: false } };

export default function NotFound() {
  return (
    <PlainPage>
      <div className="max-w-xl">
        <h1 className="font-display text-4xl leading-tight sm:text-5xl">Nothing on this frame</h1>
        <p className="mt-5 text-lg">There is no page at this address. It may have a typo, or the event was deleted.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/dashboard" className={buttonClass('primary', 'lg')}>
            Your events
          </Link>
          <Link href="/" className={buttonClass('outline', 'lg')}>
            Home page
          </Link>
        </div>
      </div>
    </PlainPage>
  );
}
