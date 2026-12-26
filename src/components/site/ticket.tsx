import type { ReactNode } from 'react';
import { preloadHostFont } from '@/components/brand/host-font';
import { Logo } from '@/components/brand/logo';

/** A single white ticket on a blue page, for short one-task screens. */
export function TicketPage({ children }: { children: ReactNode }) {
  preloadHostFont();
  return (
    <div className="flex min-h-dvh flex-col bg-blue">
      <header className="px-5 py-5 text-white sm:px-8">
        <Logo />
      </header>
      <main className="flex grow items-start justify-center px-5 pt-[8vh] pb-16">
        <div className="w-full max-w-md bg-cream px-6 py-8 text-ink sm:px-9 sm:py-10">{children}</div>
      </main>
    </div>
  );
}
