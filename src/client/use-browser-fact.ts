'use client';

import { useSyncExternalStore } from 'react';

const neverChanges = () => () => {};

/**
 * Something only the browser can tell, such as its time zone or whether it can
 * record video. The server's HTML and the first paint use `fallback`; the real
 * answer follows right after. Reading it directly while rendering would make
 * the two disagree.
 */
export function useBrowserFact<Value extends string | boolean>(read: () => Value, fallback: Value): Value {
  return useSyncExternalStore(neverChanges, read, () => fallback);
}
