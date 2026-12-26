import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, eq, isNotNull, ne } from 'drizzle-orm';
import Stripe from 'stripe';
import { buyerStrings, type BuyerLocale } from '@/i18n/buyer';
import { BRAND } from '@/lib/brand';
import { orderNumber } from '@/lib/orders';
import { CURRENCY, isUpgrade, upgradePriceCents, type Tier } from '@/lib/plans';
import { sellerLines } from '@/lib/terms';
import { getDb, schema } from '@/server/db';
import type { EventRow, PaymentRow } from '@/server/db/schema';
import { config } from '@/server/env';
import { endOrder, markExpired, markPaid, markRefunded, type PaidFacts, type PaidResult } from './ledger';
import { confirmOrder, hasOpenWithdrawal, tellOwner } from './orders';

const { payments } = schema;

export type PaymentMode = 'stripe' | 'test' | 'unavailable';

/** Stripe when keys are set, simulated payments on a developer's machine, otherwise off. */
export function paymentMode(): PaymentMode {
  const { stripe, localServices } = config();
  if (stripe) return 'stripe';
  return localServices ? 'test' : 'unavailable';
}

/** Real money, but nobody to buy from: the order page has to name the seller. */
export const lacksSeller = (): boolean => /^[a-z]+_live_/.test(config().stripe?.secretKey ?? '') && !BRAND.canSell;

/** What the webhook in `api/stripe/webhook` acts on. Tick these when you add the endpoint in Stripe. */
export const WEBHOOK_EVENTS = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'checkout.session.expired',
  'charge.refunded',
  'refund.failed',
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

/** Books money that went back to the buyer. A checkout still open for the event was priced for the pass it had. */
export async function settleRefund(which: { paymentId: string; isPartial?: boolean } | { orderId: string }): Promise<void> {
  const payment = 'orderId' in which ? await endOrder(which.orderId) : await markRefunded(which.paymentId, which.isPartial);
  if (!payment?.eventId) return;
  await closeCheckouts(payment.eventId).catch((error) => console.error('[payments] could not close other checkouts', error));
  const db = await getDb();
  await tellOwner(await db.select().from(payments).where(and(eq(payments.eventId, payment.eventId), eq(payments.status, 'paid'), eq(payments.boughtNothing, true))));
}

/** Books a payment that has gone through, and sees to whatever it leaves behind. */
export async function settlePayment(checkoutId: string, paymentId: string | null, facts?: PaidFacts): Promise<PaidResult | null> {
  const result = await markPaid(checkoutId, paymentId, facts);
  if (!result?.firstTime) return result;
  for (const order of result.unneeded) {
    console.error(
      `[payments] Refund this in Stripe: ${order.paymentId ?? order.checkoutId} (${order.amountCents / 100} ${order.currency}) bought nothing.`,
      order.eventId ? `Event ${order.eventId} already had the pass.` : 'Its event was deleted.',
    );
  }
  await confirmOrder(result.payment.id);
  await tellOwner(result.unneeded);
  const { eventId, id } = result.payment;
  // The money is booked. A checkout that stays open is a lesser evil than answering Stripe with an error.
  if (eventId) await closeCheckouts(eventId, id).catch((error) => console.error('[payments] could not close other checkouts', error));
  return result;
}

export interface Agreement {
  termsVersion: string;
  /** The language they read it in. */
  locale: BuyerLocale;
  at: Date;
}

/** Records the order with what the buyer agreed to, then returns the page where they pay for it. */
export async function startCheckout(
  event: EventRow,
  host: { id: string; email: string },
  tier: Tier,
  appUrl: string,
  agreement: Agreement,
): Promise<string> {
  const mode = paymentMode();
  if (mode === 'unavailable') throw new Error('Payments are not set up on this server.');
  if (lacksSeller()) throw new Error('Set NEXT_PUBLIC_LEGAL_NAME, NEXT_PUBLIC_LEGAL_ADDRESS and NEXT_PUBLIC_SUPPORT_EMAIL before taking real payments.');
  if (!isUpgrade(event.tier, tier)) throw new Error(`${event.tier} to ${tier} is not an upgrade.`);

  if (await hasOpenWithdrawal(event.id)) throw new Error('The buyer has withdrawn from the pass this would build on.');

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
      consentedAt: agreement.at,
      termsVersion: agreement.termsVersion,
      locale: agreement.locale,
    })
    .returning();

  if (mode === 'test') {
    const checkoutId = `test_${randomUUID()}`;
    await db.update(payments).set({ checkoutId }).where(eq(payments.id, payment!.id));
    return `${eventUrl}/pass/test-checkout?checkout=${checkoutId}`;
  }

  const metadata = { paymentId: payment!.id, eventId: event.id, tier };
  const { taxNote, stripe } = config();
  const { stripe: words } = buyerStrings(agreement.locale);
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
            // If Stripe is ever told to work out VAT, it comes out of the price and is not added to it.
            tax_behavior: 'inclusive',
            product_data: {
              name: words.product(tier),
              description: event.tier === 'free' ? words.forEvent(event.title) : words.upgrade(event.tier, event.title),
            },
          },
        },
      ],
      metadata,
      // Left to the browser for the others, because Stripe speaks more languages than we do.
      locale: agreement.locale === 'fr' ? 'fr' : 'auto',
      payment_intent_data: { metadata },
      billing_address_collection: 'required',
      // Everyone pays the price they agreed to, in euros. Converted prices hold a fee.
      adaptive_pricing: { enabled: false },
      invoice_creation: {
        enabled: true,
        invoice_data: {
          description: words.invoice(orderNumber(payment!.id)),
          footer: [sellerLines().join(' · '), taxNote].filter(Boolean).join('\n'),
          metadata,
        },
      },
      ...(stripe?.promotionCodes ? { allow_promotion_codes: true } : {}),
      success_url: `${eventUrl}/pass?checkout={CHECKOUT_SESSION_ID}`,
      cancel_url: `${eventUrl}/pass/order?pick=${tier}`,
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
  await settlePayment(session.id, paymentIntentId(session), paidFacts(session));
  return 'paid';
}

export const paidFacts = (session: Stripe.Checkout.Session): PaidFacts => ({
  amountCents: session.amount_total,
  country: session.customer_details?.address?.country,
});

/** Stripe's page for the invoice of a paid order. Asked for when needed, because its address changes. */
export async function invoiceUrl(payment: Pick<PaymentRow, 'provider' | 'checkoutId'>): Promise<string | null> {
  if (payment.provider !== 'stripe' || !payment.checkoutId || !config().stripe) return null;
  const { invoice } = await stripeClient().checkout.sessions.retrieve(payment.checkoutId, { expand: ['invoice'] });
  return invoice && typeof invoice === 'object' ? (invoice.hosted_invoice_url ?? null) : null;
}

export function paymentIntentId(session: Stripe.Checkout.Session): string | null {
  return typeof session.payment_intent === 'string' ? session.payment_intent : (session.payment_intent?.id ?? null);
}
