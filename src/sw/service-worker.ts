import { listQueue } from '@/client/queue/db';
import { syncQueue } from '@/client/queue/sync';

/**
 * Two jobs: open the camera page when there is no signal, and finish uploads
 * after the tab is closed on browsers that support background sync.
 */

interface ExtendableEventLike extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface FetchEventLike extends ExtendableEventLike {
  request: Request;
  respondWith(response: Promise<Response>): void;
}
interface SyncEventLike extends ExtendableEventLike {
  tag: string;
}
interface WorkerScope {
  location: Location;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEventLike) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEventLike) => void): void;
  addEventListener(type: 'sync', listener: (event: SyncEventLike) => void): void;
  addEventListener(type: 'message', listener: (event: ExtendableEventLike & { data: unknown }) => void): void;
}

/** Sent by the page once it has loaded, because the very first visit happens before this worker exists. */
export interface RememberMessage {
  type: 'remember';
  page: string;
  assets: string[];
}

const scope = self as unknown as WorkerScope;
const PAGES = 'pages-v1';
const ASSETS = 'assets-v1';
const MAX_ASSETS = 220;
const SLOW_NETWORK_MS = 4000;

const isGuestPage = (pathname: string) => /^\/e\/[^/]+$/.test(pathname);
const isAsset = (pathname: string) => /^\/(_next\/static|fonts|icons)\//.test(pathname);
const pageKey = (url: URL) => url.origin + url.pathname;

scope.addEventListener('install', (event) => event.waitUntil(scope.skipWaiting()));

scope.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name !== PAGES && name !== ASSETS).map((name) => caches.delete(name)));
      await scope.clients.claim();
    })(),
  );
});

scope.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.location.origin) return;
  if (request.mode === 'navigate' && isGuestPage(url.pathname)) event.respondWith(openPage(event, url));
  else if (isAsset(url.pathname)) event.respondWith(openAsset(request));
});

scope.addEventListener('sync', (event) => {
  if (event.tag !== 'upload-queue') return;
  event.waitUntil(
    (async () => {
      await syncQueue({ force: true });
      // Failing on purpose asks the browser to wake us again later.
      if ((await listQueue()).some((item) => item.state === 'waiting')) throw new Error('some uploads are still waiting');
    })(),
  );
});

scope.addEventListener('message', (event) => {
  const message = event.data as RememberMessage | undefined;
  if (message?.type === 'remember') event.waitUntil(remember(message));
});

/** Fresh page when there is signal, the last good copy when there is not or it is crawling. */
async function openPage(event: FetchEventLike, url: URL): Promise<Response> {
  const cache = await caches.open(PAGES);
  const saved = await cache.match(pageKey(url));
  try {
    const response = await fetch(event.request, saved ? { signal: AbortSignal.timeout(SLOW_NETWORK_MS) } : undefined);
    if (isHtml(response)) event.waitUntil(keepPage(cache, url, response.clone()));
    return response;
  } catch {
    return saved ?? noConnection();
  }
}

/** Never the page that asks for the code: without signal it is of no use, and it would take the camera's place. */
async function keepPage(cache: Cache, url: URL, response: Response): Promise<void> {
  if ((await response.clone().text()).includes('data-code-gate')) return;
  await cache.put(pageKey(url), response);
}

/** Asset names change with their content, so a saved copy is always right. */
async function openAsset(request: Request): Promise<Response> {
  const cache = await caches.open(ASSETS);
  const saved = await cache.match(request, { ignoreVary: true });
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) void cache.put(request, response.clone()).then(() => trim(cache));
  return response;
}

async function trim(cache: Cache): Promise<void> {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((key) => cache.delete(key)));
}

async function remember({ page, assets }: RememberMessage): Promise<void> {
  const url = new URL(page, scope.location.origin);
  const [pages, assetCache] = await Promise.all([caches.open(PAGES), caches.open(ASSETS)]);
  if (isGuestPage(url.pathname)) {
    const response = await fetch(url, { credentials: 'same-origin' }).catch(() => null);
    if (response && isHtml(response)) await keepPage(pages, url, response);
  }
  await Promise.all(
    assets
      .filter((asset) => new URL(asset).origin === scope.location.origin && isAsset(new URL(asset).pathname))
      .map(async (asset) => {
        if (await assetCache.match(asset)) return;
        const response = await fetch(asset).catch(() => null);
        if (response?.ok) await assetCache.put(asset, response);
      }),
  );
}

function isHtml(response: Response): boolean {
  return response.ok && !response.redirected && (response.headers.get('content-type') ?? '').includes('text/html');
}

function noConnection(): Response {
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No connection</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f0a428;color:#13235b;font:18px/1.5 system-ui,sans-serif">
<main style="max-width:22rem;padding:2rem"><h1 style="font-size:1.75rem;line-height:1.2;margin:0 0 .75rem">No connection</h1>
<p style="margin:0 0 1.5rem">The camera needs signal the first time you open it. Try again by a window or on the Wi-Fi.</p>
<button onclick="location.reload()" style="font:inherit;font-weight:700;padding:.8rem 1.4rem;border:0;border-radius:4px;background:#13235b;color:#fff">Try again</button></main>`,
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}
