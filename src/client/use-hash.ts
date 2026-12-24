'use client';

import { useSyncExternalStore } from 'react';

function watch(notify: () => void) {
  window.addEventListener('hashchange', notify);
  window.addEventListener('popstate', notify);
  return () => {
    window.removeEventListener('hashchange', notify);
    window.removeEventListener('popstate', notify);
  };
}

/** The part after "#", without the "#". Screens live there so the back button moves between them. */
export function useHash(): string {
  return useSyncExternalStore(
    watch,
    () => window.location.hash.slice(1),
    () => '',
  );
}

/** `replace` changes the address without adding a step to the back button. */
export function goToHash(hash: string, { replace = false } = {}): void {
  const url = window.location.pathname + window.location.search + (hash && `#${hash}`);
  if (replace) window.history.replaceState(window.history.state, '', url);
  else window.history.pushState(null, '', url);
  // The browser stays quiet about pushState and replaceState, so tell the hooks ourselves.
  window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
}
