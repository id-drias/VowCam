import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, eq, isNotNull, ne } from 'drizzle-orm';
import Stripe from 'stripe';
import { BRAND } from '@/lib/brand';
import { CURRENCY, isUpgrade, PLANS, upgradePriceCents, type Tier } from '@/lib/plans';
import { getDb, schema } from '@/server/db';
import type { EventRow } from '@/server/db/schema';
import { config } from '@/server/env';
import { markExpired, markPaid, type PaidResult } from './ledger';

const { payments } = schema;

export type PaymentMode = 'stripe' | 'test' | 'unavailable';

/** Stripe when keys are set, simulated payments on a developer's machine, otherwise off. */
export function paymentMode(): PaymentMode {
  const { stripe, localServices } = config();
  if (stripe) return 'stripe';
  return localServices ? 'test' : 'unavailable';
}

/** What the webhook in `api/stripe/webhook` acts on. Tick these when you add the endpoint in Stripe. */
export const WEBHOOK_EVENTS = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'checkout.session.expired',
  'charge.refunded',
  'charge.dispute.created',
  'charge.dispute.updated',
  'charge.dispute.closed',
] as const satisfies Stripe.Event['type'][];

let client: Stripe | undefined;

export function stripeClient(): Stripe {
  const { stripe } = config();
  if (!stripe) throw new Error('Stripe is not configured.');
  client ??= new Stripe(stripe.secretKey, { appInfo: { name: BRAND.name } });
  return client;
}

/** Tests put a stand-in here. */
export function setStripeClient(next: Stripe | undefined): void {
  client = next;
}

/**
 * Closes the checkouts of an event that are still open, so the host cannot pay
 * twice. Returns one that can no longer be closed because the host has already
 * been through it: that money is here or on its way.
 */
export async function closeCheckouts(eventId: string, exceptPaymentId?: string): Promise<string | null> {
  const db = await getDb();
  const open = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.eventId, eventId),
        eq(payments.status, 'pending'),
        isNotNull(payments.checkoutId),
        exceptPaymentId ? ne(payments.id, exceptPaymentId) : undefined,
      ),
    );
  let settling: string | null = null;
  const failures: unknown[] = [];
  for (const { checkoutId, provider } of open) {
    try {
      // Without keys there is nobody to ask. Should money come after all, it is still booked.
      const isSettling = provider === 'stripe' && config().stripe !== null && (await closeAtStripe(checkoutId!)) === 'settling';
      if (isSettling) settling = checkoutId;
      else await markExpired(checkoutId!);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) throw failures[0];
  return settling;
}

async function closeAtStripe(checkoutId: string): Promise<'closed' | 'settling'> {
  const { sessions } = stripeClient().checkout;
  try {
    await sessions.expire(checkoutId);
    return 'closed';
  } catch (refusal) {
    // Stripe only closes open checkouts, so ask what became of this one.
    let session: Stripe.Checkout.Session;
    try {
      session = await sessions.retrieve(checkoutId, { expand: ['payment_intent'] });
    } catch (error) {
      // Opened with other keys, such as the test ones. Nobody can pay it here.
      if ((error as { code?: string }).code === 'resource_missing') return 'closed';
      throw error;
    }
    if (session.status === 'open') throw refusal;
    if (session.status !== 'complete') return 'closed';
    if (session.payment_status !== 'unpaid') return 'settling';
    const intent = typeof session.payment_intent === 'string' ? null : session.payment_intent?.status;
    return intent === 'requires_payment_method' || intent === 'canceled' ? 'closed' : 'settling';
  }
}

/** The host went through one checkout and the bank is still at it. The others should not take money meanwhile. */
export async function awaitPayment(checkoutId: string): Promise<void> {
  const db = await getDb();
  const [payment] = await db.select().from(payments).where(eq(payments.checkoutId, checkoutId)).limit(1);
  if (payment?.eventId && payment.status === 'pending') await closeCheckouts(payment.eventId, payment.id);
}

/** Books a payment that has gone through, and sees to whatever it leaves behind. */
export async function settlePayment(checkoutId: string, paymentId: string | null): Promise<PaidResult | null> {
  const result = await markPaid(checkoutId, paymentId);
  if (!result?.firstTime) return result;
  for (const order of result.unneeded) {
    console.error(
      `[payments] Refund this in Stripe: ${order.paymentId ?? order.checkoutId} (${order.amountCents / 100} ${order.currency}) bought nothing.`,
      order.eventId ? `Event ${order.eventId} already had the pass.` : 'Its event was deleted.',
    );
  }
  const { eventId, id } = result.payment;
  // The money is booked. A checkout that stays open is a lesser evil than answering Stripe with an error.
  if (eventId) await closeCheckouts(eventId, id).catch((error) => console.error('[payments] could not close other checkouts', error));
  return result;
}

/** Records the order, then returns the page where the host pays for it. */
export async function startCheckout(
  event: EventRow,
  host: { id: string; email: string },
  tier: Tier,
  appUrl: string,
): Promise<string> {
  const mode = paymentMode();
  if (mode === 'unavailable') throw new Error('Payments are not set up on this server.');
  if (!isUpgrade(event.tier, tier)) throw new Error(`${event.tier} to ${tier} is not an upgrade.`);

  const eventUrl = `${appUrl}/dashboard/events/${event.id}`;
  const settling = await closeCheckouts(event.id);
  if (settling) return `${eventUrl}/pass?checkout=${settling}`;

  const db = await getDb();
  const amountCents = upgradePriceCents(event.tier, tier);
  const [payment] = await db
    .insert(payments)
    .values({
      eventId: event.id,
      hostId: host.id,
      eventTitle: event.title,
      buyerEmail: host.email,
      provider: mode,
      fromTier: event.tier,
      tier,
      amountCents,
      currency: CURRENCY,
    })
    .returning();

  if (mode === 'test') {
    const checkoutId = `test_${randomUUID()}`;
    await db.update(payments).set({ checkoutId }).where(eq(payments.id, payment!.id));
    return `${eventUrl}/pass/test-checkout?checkout=${checkoutId}`;
  }

  const metadata = { paymentId: payment!.id, eventId: event.id, tier };
  const session = await stripeClient().checkout.sessions.create(
    {
      mode: 'payment',
      customer_email: host.email,
      client_reference_id: payment!.id,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: CURRENCY,
            unit_amount: amountCents,
            product_data: {
              name: `${BRAND.name} ${PLANS[tier].name}`,
              description:
                event.tier === 'free'
                  ? `For "${event.title}"`
                  : `Upgrade from the ${PLANS[event.tier].name} for "${event.title}"`,
            },
          },
        },
      ],
      metadata,
      payment_intent_data: { metadata },
      success_url: `${eventUrl}/pass?checkout={CHECKOUT_SESSION_ID}`,
      cancel_url: `${eventUrl}/pass`,
    },
    { idempotencyKey: `checkout-${payment!.id}` },
  );
  if (!session.url) throw new Error('Stripe did not return a checkout page.');
  const [order] = await db.update(payments).set({ checkoutId: session.id }).where(eq(payments.id, payment!.id)).returning();
  if (!order?.eventId) {
    await stripeClient().checkout.sessions.expire(session.id);
    await markExpired(session.id);
    throw new Error('The event was deleted while its checkout was being opened.');
  }
  // Someone sharing the account may have pressed the button at the same moment.
  const twin = await closeCheckouts(event.id, order.id);
  if (!twin) return session.url;
  await closeCheckouts(event.id);
  return `${eventUrl}/pass?checkout=${twin}`;
}

/**
 * Called when the host lands back on our page. The webhook normally gets there
 * first; asking Stripe directly covers the times it is late.
 */
export async function confirmStripeCheckout(checkoutId: string): Promise<'paid' | 'pending'> {
  const session = await stripeClient().checkout.sessions.retrieve(checkoutId);
  if (session.payment_status === 'unpaid') return 'pending';
  await settlePayment(session.id, paymentIntentId(session));
  return 'paid';
}

export function paymentIntentId(session: Stripe.Checkout.Session): string | null {
  return typeof session.payment_intent === 'string' ? session.payment_intent : (session.payment_intent?.id ?? null);
}
