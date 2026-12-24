import 'server-only';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import Stripe from 'stripe';
import { BRAND } from '@/lib/brand';
import { CURRENCY, isUpgrade, PLANS, upgradePriceCents, type Tier } from '@/lib/plans';
import { getDb, schema } from '@/server/db';
import type { EventRow } from '@/server/db/schema';
import { config } from '@/server/env';
import { markPaid } from './ledger';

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
] as const satisfies Stripe.Event['type'][];

let client: Stripe | undefined;

export function stripeClient(): Stripe {
  const { stripe } = config();
  if (!stripe) throw new Error('Stripe is not configured.');
  client ??= new Stripe(stripe.secretKey, { appInfo: { name: BRAND.name } });
  return client;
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

  const db = await getDb();
  const amountCents = upgradePriceCents(event.tier, tier);
  const [payment] = await db
    .insert(payments)
    .values({ eventId: event.id, hostId: host.id, provider: mode, tier, amountCents, currency: CURRENCY })
    .returning();
  const eventUrl = `${appUrl}/dashboard/events/${event.id}`;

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
  await db.update(payments).set({ checkoutId: session.id }).where(eq(payments.id, payment!.id));
  return session.url;
}

/**
 * Called when the host lands back on our page. The webhook normally gets there
 * first; asking Stripe directly covers the times it is late.
 */
export async function confirmStripeCheckout(checkoutId: string): Promise<'paid' | 'pending'> {
  const session = await stripeClient().checkout.sessions.retrieve(checkoutId);
  if (session.payment_status === 'unpaid') return 'pending';
  await markPaid(session.id, paymentIntentId(session));
  return 'paid';
}

export function paymentIntentId(session: Stripe.Checkout.Session): string | null {
  return typeof session.payment_intent === 'string' ? session.payment_intent : (session.payment_intent?.id ?? null);
}
