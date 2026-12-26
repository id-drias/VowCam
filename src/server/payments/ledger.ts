import 'server-only';
import { and, eq, isNull } from 'drizzle-orm';
import { isUpgrade, PLANS, type Tier } from '@/lib/plans';
import { getDb, schema, type Transaction } from '@/server/db';
import type { PaymentRow } from '@/server/db/schema';

const { events, payments } = schema;

type Order = Pick<PaymentRow, 'fromTier' | 'tier'>;

/**
 * The pass an event holds is always worked out from the orders paid for it: from
 * free to Standard, from Standard to Pro. Retries, upgrades and refunds arriving
 * in any order end in the same place, and later price changes make no difference.
 * `unneeded` are orders that add nothing, such as a second one for the same pass.
 */
export function passFromOrders<T extends Order>(paid: readonly T[]): { tier: Tier; used: T[]; unneeded: T[] } {
  const used: T[] = [];
  let tier: Tier = 'free';
  for (;;) {
    const next = paid
      .filter((order) => order.fromTier === tier && isUpgrade(tier, order.tier))
      .reduce<T | null>((best, order) => (best && !isUpgrade(best.tier, order.tier) ? best : order), null);
    if (!next) return { tier, used, unneeded: paid.filter((order) => !used.includes(order)) };
    used.push(next);
    tier = next.tier;
  }
}

/** Gives the event the pass its orders add up to. Returns the orders that add nothing. */
async function applyOrders(tx: Transaction, eventId: string): Promise<PaymentRow[]> {
  // One at a time: two payments landing together must see each other.
  await tx.select({ id: events.id }).from(events).where(eq(events.id, eventId)).for('update');
  const paid = await tx
    .select()
    .from(payments)
    .where(and(eq(payments.eventId, eventId), eq(payments.status, 'paid')))
    .orderBy(payments.paidAt);
  const { tier, used, unneeded } = passFromOrders(paid);
  await tx
    .update(events)
    .set({
      tier,
      stripePaymentId: used.at(-1)?.paymentId ?? null,
      updatedAt: new Date(),
      ...(PLANS[tier].keepOriginals ? {} : { keepOriginals: false }),
    })
    .where(eq(events.id, eventId));
  return unneeded;
}

export interface PaidResult {
  payment: PaymentRow;
  firstTime: boolean;
  /** Paid orders that bought nothing: the event is gone, or already had the pass. */
  unneeded: PaymentRow[];
}

/** Safe to call any number of times: the webhook and the return page both do. */
export async function markPaid(checkoutId: string, paymentId: string | null): Promise<PaidResult | null> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [payment] = await tx.select().from(payments).where(eq(payments.checkoutId, checkoutId)).for('update');
    if (!payment) return null;
    // When Stripe says money arrived it did, even if the order was given up on in the meantime.
    const isOpen = payment.status === 'pending' || (payment.status === 'expired' && payment.provider === 'stripe');
    if (!isOpen) return { payment, firstTime: false, unneeded: [] };

    const [updated] = await tx
      .update(payments)
      .set({ status: 'paid', paymentId, paidAt: new Date() })
      .where(eq(payments.id, payment.id))
      .returning();
    const unneeded = payment.eventId ? await applyOrders(tx, payment.eventId) : [updated!];
    return { payment: updated!, firstTime: true, unneeded };
  });
}

export async function markRefunded(paymentId: string): Promise<void> {
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [payment] = await tx
      .update(payments)
      .set({ status: 'refunded', refundedAt: new Date() })
      .where(and(eq(payments.paymentId, paymentId), eq(payments.status, 'paid'), isNull(payments.refundedAt)))
      .returning();
    if (payment?.eventId) await applyOrders(tx, payment.eventId);
  });
}

export async function markExpired(checkoutId: string): Promise<void> {
  const db = await getDb();
  await db
    .update(payments)
    .set({ status: 'expired' })
    .where(and(eq(payments.checkoutId, checkoutId), eq(payments.status, 'pending')));
}
