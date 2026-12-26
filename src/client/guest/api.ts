import type { GuestStateView, GuestView } from '@/lib/guest-view';
import type { MediaKind, MediaSource } from '@/lib/media-rules';

/** The server answered and said no. `code` matches the server's GuestErrorCode. */
export class RefusedError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(code);
    this.name = 'RefusedError';
  }
}

/** The code this page came with no longer opens the event. */
export const isShutOut = (error: unknown): boolean =>
  error instanceof RefusedError && (error.code === 'code_required' || error.code === 'blocked');

/** The request never got an answer: no signal, a timeout, or the server is down. */
export class UnreachableError extends Error {
  constructor(cause?: unknown) {
    super('unreachable', { cause });
    this.name = 'UnreachableError';
  }
}

export interface Credentials {
  token?: string | null;
  key?: string | null;
}

export async function call<T>(path: string, init: RequestInit, credentials: Credentials, timeoutMs = 20_000): Promise<T> {
  const headers = new Headers(init.headers);
  if (credentials.token) headers.set('Authorization', `Bearer ${credentials.token}`);
  if (credentials.key) headers.set('X-Event-Key', credentials.key);
  if (init.body) headers.set('Content-Type', 'application/json');

  let response: Response;
  try {
    response = await fetch(path, { ...init, headers, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    throw new UnreachableError(error);
  }
  if (response.status >= 500) throw new UnreachableError(response.status);
  const body = (await response.json().catch(() => {
    // A hotel Wi-Fi login page answers everything with HTML.
    throw new UnreachableError('not json');
  })) as T & { error?: string };
  if (!response.ok) {
    throw new RefusedError(body.error ?? 'unknown', response.status, Number(response.headers.get('Retry-After')) || null);
  }
  return body;
}

export interface JoinResponse {
  guest: GuestView;
  token: string;
}

export function join(
  slug: string,
  body: { displayName?: string | null; key?: string | null; token?: string | null; capturedAt?: string | null },
) {
  return call<JoinResponse>(`/api/e/${slug}/join`, { method: 'POST', body: JSON.stringify(body) }, {}, 10_000);
}

export function fetchState(slug: string, credentials: Credentials) {
  return call<GuestStateView>(`/api/e/${slug}/state`, { cache: 'no-store' }, credentials, 10_000);
}

interface Target {
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
}

export interface ReserveBody {
  clientId: string;
  kind: MediaKind;
  source: MediaSource;
  mimeType: string;
  sizeBytes: number;
  thumbnailBytes: number | null;
  cleanBytes: number | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  capturedAt: string;
  filename: string | null;
}

export interface ReserveResponse {
  mediaId: string;
  done: boolean;
  shotsUsed: number;
  targets: { original: Target; thumbnail: Target | null; clean: Target | null } | null;
}

export function reserve(slug: string, body: ReserveBody, credentials: Credentials) {
  return call<ReserveResponse>(`/api/e/${slug}/uploads`, { method: 'POST', body: JSON.stringify(body) }, credentials);
}

export function complete(slug: string, mediaId: string, credentials: Credentials) {
  return call<{ mediaId: string }>(`/api/e/${slug}/uploads/${mediaId}/complete`, { method: 'POST' }, credentials, 30_000);
}

/** Straight to storage. Slow links get time in proportion to the file: 30 seconds plus a second per 20 KB. */
export async function putFile(target: Target, bytes: ArrayBuffer): Promise<void> {
  let response: Response;
  try {
    response = await fetch(target.url, {
      method: target.method,
      headers: target.headers,
      body: bytes,
      signal: AbortSignal.timeout(30_000 + Math.round(bytes.byteLength / 20)),
    });
  } catch (error) {
    throw new UnreachableError(error);
  }
  if (response.status >= 500) throw new UnreachableError(response.status);
  if (!response.ok) throw new RefusedError('storage_refused', response.status);
}
