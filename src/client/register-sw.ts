import type { RememberMessage } from '@/sw/service-worker';

const enabled = () => process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator;

/** Caching dev files would serve yesterday's code, so the worker only runs in production builds. */
export function registerServiceWorker(): void {
  if (!enabled()) return;
  navigator.serviceWorker
    .register('/sw.js', { scope: '/', updateViaCache: 'none' })
    .then(rememberThisPage)
    .catch((error) => console.warn('[sw] not available', error));
}

/** Makes the page open without signal from now on. Called again after joining, when more of the app has loaded. */
export async function rememberThisPage(): Promise<void> {
  if (!enabled()) return;
  const registration = await navigator.serviceWorker.ready;
  const assets = performance.getEntriesByType('resource').map((entry) => entry.name);
  registration.active?.postMessage({
    type: 'remember',
    page: window.location.pathname + window.location.search,
    assets: [...new Set(assets)],
  } satisfies RememberMessage);
}
