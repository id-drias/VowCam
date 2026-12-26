import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { preloadHostFont } from '@/components/brand/host-font';
import { Logo } from '@/components/brand/logo';
import { buttonClass } from '@/components/ui/button';
import { buyerStrings } from '@/i18n/buyer';
import { getHost } from '@/server/auth/session';
import { getBuyerLocale } from '@/server/buyer-locale';
import { signOutAction } from '@/server/events/actions';

export function HostShell({ children }: { children: ReactNode }) {
  preloadHostFont();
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
      <footer className="border-t-2 border-tint-2">
        <Suspense fallback={<div className="h-21" />}>
          <FooterLinks />
        </Suspense>
      </footer>
    </div>
  );
}

/** Leads to what buyers need, so it speaks their language on every page. */
async function FooterLinks() {
  const locale = await getBuyerLocale();
  const { footer, yourOrders } = buyerStrings(locale);
  const links = [
    { href: '/dashboard/orders', label: yourOrders },
    { href: '/dashboard/orders', label: footer.withdraw },
    { href: '/terms', label: footer.terms },
    { href: '/privacy', label: footer.privacy },
  ];
  return (
    <nav lang={locale} aria-label={footer.label} className="mx-auto flex max-w-6xl flex-wrap gap-x-7 gap-y-1 px-5 py-5 text-sm font-semibold sm:px-8">
      {links.map(({ href, label }) => (
        <Link key={href + label} href={href} className="inline-flex min-h-11 items-center hover:underline">
          {label}
        </Link>
      ))}
    </nav>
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
