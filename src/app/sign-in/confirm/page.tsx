import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { TicketPage } from '@/components/site/ticket';
import { buttonClass } from '@/components/ui/button';
import { safePath } from '@/lib/safe-path';

export const metadata: Metadata = { title: 'Finish signing in', robots: { index: false }, referrer: 'no-referrer' };

/** Where emailed links land. Signing in takes a click, so mail scanners cannot use the link up. */
export default function ConfirmPage({ searchParams }: PageProps<'/sign-in/confirm'>) {
  return (
    <TicketPage>
      <h1 className="font-display text-3xl">One more tap</h1>
      <p className="mt-3">Press the button to finish signing in on this device.</p>
      <Suspense fallback={<div className="mt-7 h-14" />}>
        <ConfirmForm searchParams={searchParams} />
      </Suspense>
    </TicketPage>
  );
}

async function ConfirmForm({ searchParams }: Pick<PageProps<'/sign-in/confirm'>, 'searchParams'>) {
  const { token, callbackURL } = await searchParams;
  if (typeof token !== 'string') redirect('/sign-in');
  const next = safePath(typeof callbackURL === 'string' ? callbackURL : null);
  return (
    <form action="/api/auth/magic-link/verify" method="get" className="mt-7">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="callbackURL" value={next} />
      <input type="hidden" name="errorCallbackURL" value={`/sign-in?next=${encodeURIComponent(next)}`} />
      <button type="submit" className={buttonClass('primary', 'lg', 'w-full')}>
        Sign in
      </button>
    </form>
  );
}
