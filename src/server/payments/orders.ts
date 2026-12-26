import 'server-only';
import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm';
import type Stripe from 'stripe';
import { BRAND } from '@/lib/brand';
import { isWithinWithdrawal } from '@/lib/orders';
import { getDb, schema } from '@/server/db';
import type { EventRow, PaymentRow } from '@/server/db/schema';
import { sendEmail, type EmailMessage } from '@/server/email';
import { boughtNothingEmail, failedRefundEmail, orderConfirmedEmail, ownerNoticeEmail, withdrawalReceivedEmail } from '@/server/email/orders';
import { isUuid } from '@/server/events/queries';
import { closeCheckouts, settleRefund, stripeClient } from './index';

const { events, payments } = schema;
const DAY_MS = 24 * 60 * 60_000;

/** An order that was paid for, with the event it belongs to unless that has been deleted. */
export interface Order {
  payment: PaymentRow & { paidAt: Date };
  event: EventRow | null;
}

const settled = and(isNotNull(payments.paidAt), inArray(payments.status, ['paid', 'refunded']));
/** Withdrawn, and the money has not gone back yet. */
const openWithdrawal = and(eq(payments.status, 'paid'), isNotNull(payments.withdrawnAt));

/** Everything a host has ever paid for, newest first. */
export async function listOrders(hostId: string): Promise<Order[]> {
  const db = await getDb();
  const rows = await db
    .select({ payment: payments, event: events })
    .from(payments)
    .leftJoin(events, eq(events.id, payments.eventId))
    .where(and(eq(payments.hostId, hostId), settled))
    .orderBy(desc(payments.paidAt));
  return rows as Order[];
}

/** One order, only for the host who made it. */
export async function getOrder(orderId: string, hostId: string): Promise<Order | null> {
  if (!isUuid(orderId)) return null;
  return (await listOrders(hostId)).find((order) => order.payment.id === orderId) ?? null;
}

/** The order behind a checkout of this event, for the page the buyer lands on after paying. */
export async function getOrderByCheckout(checkoutId: string, eventId: string): Promise<PaymentRow | null> {
  const db = await getDb();
  const [payment] = await db.select().from(payments).where(and(eq(payments.checkoutId, checkoutId), eq(payments.eventId, eventId))).limit(1);
  return payment ?? null;
}

/** An upgrade would build on a pass that is on its way out. */
export async function hasOpenWithdrawal(eventId: string): Promise<boolean> {
  const db = await getDb();
  return (await db.select({ id: payments.id }).from(payments).where(and(eq(payments.eventId, eventId), openWithdrawal)).limit(1)).length > 0;
}

/** Whether a photo has arrived since this was paid. */
function isUsed({ payment, event }: Order): boolean {
  if (payment.boughtNothing) return false;
  return event ? event.lastFileAt !== null && event.lastFileAt > payment.paidAt : payment.usedAt !== null;
}

export function canWithdraw(order: Order, now = new Date()): boolean {
  const { payment } = order;
  if (payment.status !== 'paid' || payment.withdrawnAt) return false;
  return isWithinWithdrawal(payment.paidAt, now) || !isUsed(order);
}

/** All of it comes back by itself while nothing has been used, or was paid. Otherwise the owner works out the fair share. */
export const refundsInFull = (order: Order): boolean => !isUsed(order) || order.payment.amountCents === 0;

/** An upgrade is worth nothing without the pass it builds on, so the two go together. Unless there is a second one of those. */
export function builtOn(order: Order, all: readonly Order[]): Order[] {
  const { id, eventId, tier } = order.payment;
  if (!eventId || order.payment.boughtNothing) return [];
  const others = all.filter(({ payment }) => payment.id !== id && payment.eventId === eventId && payment.status === 'paid' && !payment.withdrawnAt);
  if (others.some(({ payment }) => payment.tier === tier)) return [];
  return others.filter(({ payment }) => payment.fromTier === tier);
}

export interface WithdrawalStatement {
  name: string;
  /** Where the acknowledgement goes. */
  email: string;
}

/**
 * The buyer withdraws. That counts from this moment, whatever happens to the refund or the emails afterwards: all of them
 * are tried again by the daily clean-up. Returns false when the order cannot be withdrawn from (any more).
 */
export async function withdraw(orderId: string, hostId: string, statement: WithdrawalStatement): Promise<boolean> {
  const order = await getOrder(orderId, hostId);
  return order !== null && record(order, await listOrders(hostId), statement);
}

/** The same for a buyer who has deleted their account and wrote to us instead. Only for the owner's command. */
export async function withdrawWithoutAccount(orderId: string, statement: WithdrawalStatement): Promise<boolean> {
  const db = await getDb();
  const [payment] = await db.select().from(payments).where(and(eq(payments.id, orderId), isNull(payments.hostId), settled)).limit(1);
  return payment !== undefined && record({ payment: payment as Order['payment'], event: null }, [], statement);
}

async function record(order: Order, all: readonly Order[], statement: WithdrawalStatement): Promise<boolean> {
  if (!canWithdraw(order)) return false;
  const orderId = order.payment.id;
  const covered = [order, ...builtOn(order, all)];

  const db = await getDb();
  const withdrawnAt = new Date();
  const taken = await db.transaction(async (tx) => {
    const rows: PaymentRow[] = [];
    for (const each of covered) {
      const [row] = await tx
        .update(payments)
        .set({ withdrawnAt, withdrawnName: statement.name, withdrawalEmail: statement.email, refundDue: refundsInFull(each), ownerToldAt: null })
        .where(and(eq(payments.id, each.payment.id), eq(payments.status, 'paid'), isNull(payments.withdrawnAt)))
        .returning();
      if (row) rows.push(row);
    }
    return rows;
  });
  // The first of two clicks has seen to it.
  if (!taken.some((row) => row.id === orderId)) return true;

  // An upgrade somebody is about to pay for in another tab would build on nothing.
  if (order.payment.eventId) await closeCheckouts(order.payment.eventId).catch((error) => console.error('[payments] could not close other checkouts', error));
  // Upgrades first, so that the event steps down one pass at a time.
  for (const row of [...taken].reverse()) if (row.refundDue) await payBack(row);
  await acknowledge(taken);
  await tellOwner(taken);
  return true;
}

/** Tried again every day until it works. */
async function payBack(payment: PaymentRow): Promise<void> {
  try {
    if (payment.provider === 'stripe' && payment.paymentId && payment.amountCents > 0) {
      const refund = await stripeClient()
        .refunds.create({ payment_intent: payment.paymentId, reason: 'requested_by_customer' }, { idempotencyKey: `withdrawal-${payment.id}-${new Date().toISOString().slice(0, 10)}` })
        .catch((error: unknown) => {
          // Done already, by the owner or by an earlier try whose answer got lost.
          if ((error as { code?: string }).code !== 'charge_already_refunded') throw error;
        });
      if (refund && (refund.status === 'failed' || refund.status === 'canceled')) throw new Error(`Stripe says the refund ${refund.status}: ${refund.failure_reason ?? 'no reason given'}`);
    }
    await settleRefund({ orderId: payment.id });
  } catch (error) {
    console.error(`[payments] The refund for withdrawn order ${payment.id} did not go through`, error);
  }
}

/** A bank can send a refund back days later. Then only a person can find another way to pay. */
export async function reportFailedRefund(refund: Stripe.Refund): Promise<void> {
  const paymentId = typeof refund.payment_intent === 'string' ? refund.payment_intent : (refund.payment_intent?.id ?? null);
  const db = await getDb();
  const [payment] = paymentId ? await db.select().from(payments).where(eq(payments.paymentId, paymentId)).limit(1) : [];
  console.error(`[payments] Refund ${refund.id} for ${payment?.id ?? 'an unknown order'} came back: ${refund.failure_reason ?? 'no reason given'}`);
  // An error here makes Stripe send the message again.
  if (payment && BRAND.hasSupportEmail) await sendEmail(failedRefundEmail(BRAND.supportEmail, payment));
}

type Sent = 'confirmationSentAt' | 'withdrawalSentAt' | 'ownerToldAt' | 'ownerRemindedAt';
/** Longer than any email takes. */
const CLAIM_MS = 5 * 60_000;

/**
 * Sends an email about orders once. Claimed first, so that two servers do not both send it. If the sending fails, or the
 * server dies in the middle of it, the email is still due, and the daily clean-up sends it.
 */
async function sendOnce(rows: PaymentRow[], column: Sent, message: (rows: PaymentRow[]) => EmailMessage | null): Promise<void> {
  if (rows.length === 0) return;
  const db = await getDb();
  const now = new Date();
  const claimed = await db
    .update(payments)
    .set({ mailClaimedAt: now })
    .where(
      and(
        inArray(payments.id, rows.map((row) => row.id)),
        isNull(payments[column]),
        or(isNull(payments.mailClaimedAt), lt(payments.mailClaimedAt, new Date(now.getTime() - CLAIM_MS))),
      ),
    )
    .returning();
  if (claimed.length === 0) return;
  // As they are now, and in the order they came: a lot can have happened since they were read.
  const fresh = rows.flatMap((row) => claimed.find((each) => each.id === row.id) ?? []);
  let sent = false;
  try {
    const email = message(fresh);
    if (email) await sendEmail(email);
    sent = true;
  } catch (error) {
    console.error(`[payments] An email about order ${fresh.map((row) => row.id).join(', ')} did not go out. The daily clean-up tries again.`, error);
  }
  await db
    .update(payments)
    .set({ mailClaimedAt: null, ...(sent ? { [column]: new Date() } : {}) })
    .where(inArray(payments.id, fresh.map((row) => row.id)));
}

/** The contract and its terms, in a form the buyer keeps. Or, if the money bought nothing, the news that it goes back. */
export async function confirmOrder(orderId: string): Promise<void> {
  const db = await getDb();
  const rows = await db.select().from(payments).where(and(eq(payments.id, orderId), eq(payments.status, 'paid'), isNull(payments.withdrawnAt), isNotNull(payments.buyerEmail)));
  await sendOnce(rows, 'confirmationSentAt', ([payment]) =>
    payment!.boughtNothing ? boughtNothingEmail(payment!.buyerEmail!, payment!) : orderConfirmedEmail(payment!.buyerEmail!, payment as Order['payment']),
  );
}

const acknowledge = (rows: PaymentRow[]) => sendOnce(rows, 'withdrawalSentAt', (fresh) => withdrawalReceivedEmail(fresh[0]!.withdrawalEmail!, fresh));

/** About withdrawals, and about money that bought nothing. The law gives 14 days to pay it back. */
export async function tellOwner(rows: PaymentRow[], column: 'ownerToldAt' | 'ownerRemindedAt' = 'ownerToldAt'): Promise<void> {
  if (BRAND.hasSupportEmail) return sendOnce(rows, column, (fresh) => ownerNoticeEmail(BRAND.supportEmail, fresh, column === 'ownerRemindedAt'));
  for (const row of rows) console.error(`[payments] Order ${row.id} needs you: withdrawn, or bought nothing. Set NEXT_PUBLIC_SUPPORT_EMAIL to get this by email.`);
}

const TRY_AGAIN_FOR_MS = 60 * DAY_MS;
const REMIND_AFTER_MS = 9 * DAY_MS;

/** Refunds and emails that did not go through the first time, and a reminder for the owner before the time is up. */
export async function finishOrders(now: Date): Promise<void> {
  const db = await getDb();
  const recent = gt(payments.paidAt, new Date(now.getTime() - TRY_AGAIN_FOR_MS));
  const find = (where: ReturnType<typeof and>) => db.select().from(payments).where(where).orderBy(payments.createdAt);

  for (const payment of await find(and(openWithdrawal, eq(payments.refundDue, true)))) await payBack(payment);
  for (const payment of await find(and(eq(payments.status, 'paid'), recent, isNull(payments.confirmationSentAt)))) await confirmOrder(payment.id);
  for (const rows of together(await find(and(isNotNull(payments.withdrawnAt), isNull(payments.withdrawalSentAt))))) await acknowledge(rows);
  for (const rows of together(await find(and(isNotNull(payments.withdrawnAt), isNull(payments.ownerToldAt))))) await tellOwner(rows);
  for (const payment of await find(and(eq(payments.status, 'paid'), eq(payments.boughtNothing, true), isNull(payments.withdrawnAt), isNull(payments.ownerToldAt)))) await tellOwner([payment]);
  const overdue = and(openWithdrawal, lt(payments.withdrawnAt, new Date(now.getTime() - REMIND_AFTER_MS)), isNull(payments.ownerRemindedAt));
  for (const rows of together(await find(overdue))) await tellOwner(rows, 'ownerRemindedAt');
}

/** Orders that one press of the button covered. */
function together(rows: PaymentRow[]): PaymentRow[][] {
  const groups = new Map<string, PaymentRow[]>();
  for (const row of rows) {
    const key = `${row.withdrawalEmail} ${row.withdrawnAt?.getTime()}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()];
}
