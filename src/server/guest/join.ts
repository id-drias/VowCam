import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { PLANS } from '@/lib/plans';
import { getDb, schema } from '@/server/db';
import type { EventRow, GuestSessionRow } from '@/server/db/schema';
import type { GuestErrorCode } from '@/server/http/responses';
import { issueGuestToken } from './token';

const { events, guestSessions } = schema;

export type JoinResult = { ok: true; guest: GuestSessionRow; token: string } | { ok: false; code: GuestErrorCode };

/** Adds a phone to the event. The guest limit is checked and counted in one statement, so a rush at the door cannot overshoot it. */
export async function joinEvent(event: EventRow, displayName: string | null): Promise<JoinResult> {
  if (!event.isActive) return { ok: false, code: 'paused' };
  const { maxGuests } = PLANS[event.tier];
  const db = await getDb();

  return db.transaction(async (tx) => {
    const [counted] = await tx
      .update(events)
      .set({ guestCount: sql`${events.guestCount} + 1` })
      .where(and(eq(events.id, event.id), maxGuests === null ? undefined : lt(events.guestCount, maxGuests)))
      .returning({ id: events.id });
    if (!counted) return { ok: false, code: 'event_full' } as const;

    const id = randomUUID();
    const { token, tokenHash } = issueGuestToken(id);
    const [guest] = await tx
      .insert(guestSessions)
      .values({ id, eventId: event.id, tokenHash, displayName })
      .returning();
    return { ok: true, guest: guest!, token } as const;
  });
}

export async function renameGuest(guestId: string, displayName: string | null): Promise<GuestSessionRow> {
  const db = await getDb();
  const [guest] = await db
    .update(guestSessions)
    .set({ displayName, lastSeenAt: new Date() })
    .where(eq(guestSessions.id, guestId))
    .returning();
  return guest!;
}

/** Keeps "last seen" useful without a write on every request. */
export async function touchGuest(guestId: string): Promise<void> {
  const db = await getDb();
  const stale = new Date(Date.now() - 5 * 60_000);
  await db
    .update(guestSessions)
    .set({ lastSeenAt: new Date() })
    .where(and(eq(guestSessions.id, guestId), or(isNull(guestSessions.lastSeenAt), lt(guestSessions.lastSeenAt, stale))));
}
