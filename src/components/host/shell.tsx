import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';
import { buttonClass } from '@/components/ui/button';
import { getHost } from '@/server/auth/session';
import { signOutAction } from '@/server/events/actions';

export function HostShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b-2 border-ink">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3 sm:px-8">
          <Logo href="/dashboard" compact />
          <div className="flex items-center gap-2 sm:gap-4">
            <Suspense fallback={null}>
              <Account />
            </Suspense>
            <Link href="/dashboard/new" className={buttonClass('primary', 'sm')}>
              New event
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl grow px-5 pt-8 pb-24 sm:px-8 sm:pt-12">{children}</main>
    </div>
  );
}

async function Account() {
  const host = await getHost();
  // Each page decides where a signed-out visitor goes; the header just stays quiet.
  if (!host) return null;
  return (
    <>
      <span className="hidden max-w-60 truncate text-sm text-ink-soft md:block">{host.email}</span>
      <form action={signOutAction}>
        <button type="submit" className="min-h-11 rounded-card px-2 text-sm font-semibold hover:underline">
          Sign out
        </button>
      </form>
    </>
  );
}
