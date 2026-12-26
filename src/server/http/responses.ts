import 'server-only';

/** Reasons a guest request can be turned down. The phone decides what to do by code, never by wording. */
export type GuestErrorCode =
  | 'not_found'
  | 'code_required'
  | 'session_required'
  | 'blocked'
  | 'paused'
  | 'event_full'
  | 'roll_full'
  | 'storage_full'
  | 'guest_full'
  | 'shot_limit'
  | 'not_allowed'
  | 'bad_file'
  | 'too_long'
  | 'missing_file'
  | 'locked'
  | 'too_many_requests'
  | 'invalid_request';

const STATUS: Record<GuestErrorCode, number> = {
  not_found: 404,
  code_required: 403,
  session_required: 401,
  blocked: 403,
  paused: 403,
  event_full: 403,
  roll_full: 403,
  storage_full: 403,
  guest_full: 403,
  shot_limit: 403,
  not_allowed: 403,
  bad_file: 422,
  too_long: 422,
  missing_file: 409,
  locked: 423,
  too_many_requests: 429,
  invalid_request: 400,
};

export function guestError(code: GuestErrorCode, extra: Record<string, unknown> = {}, headers?: HeadersInit): Response {
  return Response.json({ error: code, ...extra }, { status: STATUS[code], headers: { 'Cache-Control': 'no-store', ...headers } });
}

export function guestJson(body: unknown, init: ResponseInit = {}): Response {
  return Response.json(body, { ...init, headers: { 'Cache-Control': 'no-store', ...init.headers } });
}

/**
 * Who is asking, for rate limits. Proxies append to the header, so the first
 * entry is the visitor. A home or phone with IPv6 owns a whole block of
 * addresses, so only the half that names the network counts.
 */
export function clientNetwork(headers: Headers): string {
  const address = headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip') || 'local';
  if (!address.includes(':') || address.includes('.')) return address;
  const [start = '', end = ''] = address.split('::');
  const left = start.split(':').filter(Boolean);
  const right = end.split(':').filter(Boolean);
  return [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right].slice(0, 4).join(':');
}
