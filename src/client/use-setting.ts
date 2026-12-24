'use client';

import { useCallback, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** An on/off choice remembered on this phone, such as flash or sound. */
export function useSetting(name: string, fallback: boolean): [boolean, (value: boolean) => void] {
  const key = `camera-${name}`;
  const value = useSyncExternalStore(
    useCallback((notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    }, []),
    () => read(key) ?? String(fallback),
    () => String(fallback),
  );
  const set = useCallback(
    (next: boolean) => {
      try {
        localStorage.setItem(key, String(next));
      } catch {
        // Private browsing can refuse storage; the choice then lasts until the next tap.
      }
      listeners.forEach((notify) => notify());
    },
    [key],
  );
  return [value === 'true', set];
}
