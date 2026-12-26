import 'server-only';
import { and, eq } from 'drizzle-orm';
import { cache } from 'react';
import { normalizeCode } from '@/lib/ids';
import { getDb, schema } from '@/server/db';
import type { EventRow, GuestSessionRow } from '@/server/db/schema';
import { getEventBySlug } from '@/server/events/queries';
import { clientNetwork, guestError } from '@/server/http/responses';
import { checkLimit, rateLimit } from '@/server/rate-limit';
import { readGuestToken } from './token';

const { guestSessions } = schema;

export const guestCookieName = (eventId: string) => `guest_${eventId}`;

export async function findGuest(eventId: string, token: string | null | undefined): Promise<GuestSessionRow | null> {
  const parsed = readGuestToken(token);
  if (!parsed) return null;
  const db = await getDb();
  const [guest] = await db
    .select()
    .from(guestSessions)
    .where(
      and(
        eq(guestSessions.id, parsed.sessionId),
        eq(guestSessions.tokenHash, parsed.tokenHash),
        eq(guestSessions.eventId, eventId),
      ),
    )
    .limit(1);
  return guest ?? null;
}

/** Wrong codes per event and network. Generous, because everyone at a venue shares one address. */
export const WRONG_CODES = { limit: 100, seconds: 10 * 60 };

/** A page and its metadata both ask about the same code. That is one guess, not two. */
const countWrongCode = cache((what: string) => rateLimit(what, WRONG_CODES.limit, WRONG_CODES.seconds));

type KeyCheck = { opens: true } | { opens: false; retryAfterSeconds?: number };

/**
 * The only place a code is checked. Wrong ones are counted, and past the limit
 * the right one has to wait too: otherwise a script could keep trying until one
 * opens. Phones that have already joined never get here, unless they are blocked.
 */
export async function tryKey(
  event: Pick<EventRow, 'id' | 'requireJoinCode' | 'joinCode' | 'retiredCodes'>,
  key: unknown,
  headers: Headers,
): Promise<KeyCheck> {
  if (!event.requireJoinCode) return { opens: true };
  if (typeof key !== 'string' || key === '') return { opens: false };
  const guesses = `code:${event.id}:${clientNetwork(headers)}`;
  const given = normalizeCode(key);
  const right = given === event.joinCode;
  // Once right, now replaced. A projector asks every five seconds, and would soon lock out the whole venue.
  if (!right && event.retiredCodes.includes(given)) return { opens: false };
  const { allowed, retryAfterSeconds } = right ? await checkLimit(guesses, WRONG_CODES.limit) : await countWrongCode(guesses);
  if (!allowed) return { opens: false, retryAfterSeconds };
  return { opens: right };
}

export function keyRefused({ retryAfterSeconds }: Extract<KeyCheck, { opens: false }>): Response {
  return retryAfterSeconds
    ? guestError('too_many_requests', {}, { 'Retry-After': String(retryAfterSeconds) })
    : guestError('code_required');
}

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return null;
}

type Access = { event: EventRow; guest: GuestSessionRow | null; denied?: undefined } | { denied: Response };

/**
 * Gate for every guest endpoint. A device token or the code from the QR opens
 * the event. A blocked phone's token does not: it needs the code like a
 * stranger, so a new code shuts it out. The token comes in a header from the background uploader and in a
 * cookie from ordinary page requests.
 */
export async function enterEvent(request: Request, slug: string, key: string | null = request.headers.get('x-event-key')): Promise<Access> {
  const event = await getEventBySlug(slug);
  if (!event) return { denied: guestError('not_found') };

  const bearer = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  const guest = await findGuest(event.id, bearer ?? readCookie(request, guestCookieName(event.id)));
  if (guest && !guest.isBlocked) return { event, guest };

  const check = await tryKey(event, key, request.headers);
  if (check.opens) return { event, guest };
  return { denied: guest ? guestError('blocked') : keyRefused(check) };
}

type GuestAccess = { event: EventRow; guest: GuestSessionRow; denied?: undefined } | { denied: Response };

/** For endpoints that act on behalf of one phone. */
export async function enterAsGuest(request: Request, slug: string): Promise<GuestAccess> {
  const access = await enterEvent(request, slug);
  if (access.denied) return access;
  if (!access.guest) return { denied: guestError('session_required') };
  if (access.guest.isBlocked) return { denied: guestError('blocked') };
  return { event: access.event, guest: access.guest };
}
