'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

const TABS = [
  { segment: '', label: 'Overview' },
  { segment: '/gallery', label: 'Photos' },
  { segment: '/qr', label: 'Signs' },
  { segment: '/settings', label: 'Settings' },
  { segment: '/pass', label: 'Pass' },
];

export function EventTabs({ eventId }: { eventId: string }) {
  const pathname = usePathname();
  const base = `/dashboard/events/${eventId}`;
  const row = useRef<HTMLElement>(null);

  // On narrow phones the last tabs start off screen. Only the row moves, never the page.
  useEffect(() => {
    const open = row.current?.querySelector<HTMLElement>('[aria-current=page]');
    if (open) row.current?.scrollTo({ left: open.offsetLeft - (row.current.clientWidth - open.offsetWidth) / 2 });
  }, [pathname]);

  return (
    <nav ref={row} aria-label="Event" className="relative -mx-5 mt-6 overflow-x-auto border-b-2 border-ink px-5 sm:mx-0 sm:px-0">
      <ul className="flex gap-1">
        {TABS.map((tab) => {
          const href = `${base}${tab.segment}`;
          const current = tab.segment === '' ? pathname === base : pathname.startsWith(href);
          return (
            <li key={tab.label}>
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={clsx(
                  'flex min-h-12 items-center rounded-t-card px-2.5 font-semibold sm:px-4 whitespace-nowrap -outline-offset-3!',
                  current ? 'bg-ink text-white' : 'hover:bg-tint',
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
