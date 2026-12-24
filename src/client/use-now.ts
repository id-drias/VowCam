'use client';

import { useSyncExternalStore } from 'react';

const everySecond = (notify: () => void) => {
  const timer = setInterval(notify, 250);
  return () => clearInterval(timer);
};

/**
 * The current time in whole seconds, as milliseconds, corrected by the server's
 * clock. `firstRender` keeps the server's HTML and the first paint identical.
 */
export function useNow(clockOffset: number, firstRender: string): number {
  const seconds = useSyncExternalStore(
    everySecond,
    () => Math.floor((Date.now() + clockOffset) / 1000),
    () => Math.floor(new Date(firstRender).getTime() / 1000),
  );
  return seconds * 1000;
}
