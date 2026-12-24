import 'server-only';
import { and, eq, isNull } from 'drizzle-orm';
import { PLANS, TIER_ORDER, type Tier } from '@/lib/plans';
import { getDb, schema, type Transaction } from '@/server/db';
import type { PaymentRow } from '@/server/db/schema';

const { events, payments } = schema;

/**
 * The pass an event holds is always worked out from what has been paid for it,
 * so retries, upgrades and refunds arriving in any order end in the same place.
 */
export function tierForPaid(totalCents: number): Tier {
  return TIER_ORDER.findLast((tier) => PLANS[tier].priceCents <= totalCents) ?? 'free';
}

async function applyPaidTotal(tx: Transaction, eventId: string): Promise<void> {
  const paid = await tx
    .select({ amountCents: payments.amountCents, paymentId: payments.paymentId, paidAt: payments.paidAt })
    .from(payments)
    .where(and(eq(payments.eventId, eventId), eq(payments.status, 'paid')))
    .orderBy(payments.paidAt);
  const tier = tierForPaid(paid.reduce((sum, payment) => sum + payment.amountCents, 0));
  await tx
    .update(events)
    .set({
      tier,
      stripePaymentId: paid.at(-1)?.paymentId ?? null,
      updatedAt: new Date(),
      ...(PLANS[tier].keepOriginals ? {} : { keepOriginals: false }),
    })
    .where(eq(events.id, eventId));
}

/** Safe to call any number of times: the webhook and the return page both do. */
export async function markPaid(
  checkoutId: string,
  paymentId: string | null,
): Promise<{ payment: PaymentRow; firstTime: boolean } | null> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [payment] = await tx.select().from(payments).where(eq(payments.checkoutId, checkoutId)).for('update');
    if (!payment) return null;
    if (payment.status !== 'pending') return { payment, firstTime: false };

    const [updated] = await tx
      .update(payments)
      .set({ status: 'paid', paymentId, paidAt: new Date() })
      .where(eq(payments.id, payment.id))
      .returning();
    await applyPaidTotal(tx, payment.eventId);
    return { payment: updated!, firstTime: true };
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
    if (payment) await applyPaidTotal(tx, payment.eventId);
  });
}

export async function markExpired(checkoutId: string): Promise<void> {
  const db = await getDb();
  await db
    .update(payments)
    .set({ status: 'expired' })
    .where(and(eq(payments.checkoutId, checkoutId), eq(payments.status, 'pending')));
}
