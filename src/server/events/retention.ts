import 'server-only';
import { and, eq, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { NOTICE_DAYS, goesOn } from '@/lib/retention';
import { PLANS, TIER_ORDER } from '@/lib/plans';
import { getDb, schema } from '@/server/db';
import { expiringEmail } from '@/server/email/events';
import { queueEmail, warningKey } from '@/server/email/outbox';
import type { EventRow } from '@/server/db/schema';
import { closeCheckouts, confirmStripeCheckout } from '@/server/payments';
import { deleteEvent } from './mutations';

const { events, outbox, users } = schema;
const DAY_MS = 24 * 60 * 60_000;
const PER_RUN = 100;

const daysKept = sql.join([sql`case ${events.tier}`, ...TIER_ORDER.map((tier) => sql`when ${tier} then ${PLANS[tier].keptDays}::int`), sql`end`], sql` `);
/** `keptUntil` in lib/retention.ts. `greatest` skips a reveal that is not there. */
const keptUntil = sql`greatest((${events.eventDate} + 1)::timestamp at time zone 'UTC', ${events.createdAt}, ${events.revealAt}) + (${daysKept}) * interval '1 day'`;
const isBefore = (moment: Date) => sql`${keptUntil} <= ${moment.toISOString()}::timestamptz`;

/**
 * Nothing is kept for ever: the passes say how long. Hosts are told first, and an event only goes when that email went
 * out at least NOTICE_DAYS ago. A new date or a bigger pass in between saves it, and starts this over.
 */
export async function letGoOfOldEvents(now: Date): Promise<number> {
  const db = await getDb();
  const noticeFrom = new Date(now.getTime() + NOTICE_DAYS * DAY_MS);

  // Told once, but there is more time again.
  const warned = db.select({ id: events.id }).from(events).where(sql`not (${isBefore(noticeFrom)})`);
  await db.delete(outbox).where(and(inArray(outbox.eventId, warned), sql`${outbox.key} = 'expiring:' || ${outbox.eventId}`));

  const ending = await db
    .select({ event: events, host: users })
    .from(events)
    .innerJoin(users, eq(users.id, events.hostId))
    .where(and(isBefore(noticeFrom), sql`not exists (select 1 from ${outbox} where ${outbox.key} = 'expiring:' || ${events.id})`))
    .limit(PER_RUN);
  for (const { event, host } of ending) await queueEmail(warningKey(event.id), expiringEmail(host, event, goesOn(event, now)), event.id);

  const over = await db
    .select({ event: events })
    .from(events)
    .innerJoin(outbox, and(eq(outbox.eventId, events.id), sql`${outbox.key} = 'expiring:' || ${events.id}`))
    .where(and(isBefore(now), isNotNull(outbox.sentAt), lte(outbox.sentAt, new Date(now.getTime() - NOTICE_DAYS * DAY_MS))))
    .limit(PER_RUN);
  let gone = 0;
  for (const { event } of over) {
    // One that will not go does not keep the others.
    try {
      // The warning invites hosts to buy more time. Money that is on its way counts: the next run sees what came of it.
      const settling = await closeCheckouts(event.id);
      if (settling) await confirmStripeCheckout(settling);
      else if (await deleteEvent(event, isBefore(now))) gone++;
    } catch (error) {
      console.error(`[events] ${event.id} is due to go, but could not be deleted`, error);
    }
  }
  return gone;
}

/** When an event really goes: never sooner than the notice, counted from the warning if there was one. */
export async function deletedOn(event: EventRow, now = new Date()): Promise<Date> {
  const db = await getDb();
  const [warning] = await db.select({ sentAt: outbox.sentAt }).from(outbox).where(eq(outbox.key, warningKey(event.id))).limit(1);
  return goesOn(event, warning?.sentAt ?? now);
}
