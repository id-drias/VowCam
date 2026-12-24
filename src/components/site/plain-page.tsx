import type { ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';
import { SiteFooter } from './footer';

/** Logo, text, footer: for pages people come to read. */
export function PlainPage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b-2 border-ink">
        <div className="mx-auto max-w-7xl px-5 py-3 sm:px-8">
          <Logo />
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl grow px-5 pt-12 pb-20 sm:px-8 sm:pt-16">{children}</main>
      <SiteFooter />
    </div>
  );
}
