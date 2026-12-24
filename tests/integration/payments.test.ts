import { eq } from 'drizzle-orm';
import Stripe from 'stripe';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as webhook } from '@/app/api/stripe/webhook/route';
import type { Tier } from '@/lib/plans';
import { upgradePriceCents } from '@/lib/plans';
import { getDb } from '@/server/db';
import { payments } from '@/server/db/schema';
import { resetConfig } from '@/server/env';
import { startCheckout } from '@/server/payments';
import { markPaid, tierForPaid } from '@/server/payments/ledger';
import { readEvent, seedEvent, withTestApp } from '../helpers/app';

withTestApp();

const SECRET = 'whsec_test';
const stripe = new Stripe('sk_test_123');

async function order(eventId: string, hostId: string, from: Tier, tier: Tier, checkoutId: string) {
  const db = await getDb();
  await db.insert(payments).values({
    eventId,
    hostId,
    provider: 'stripe',
    tier,
    amountCents: upgradePriceCents(from, tier),
    currency: 'usd',
    checkoutId,
  });
}

async function send(type: string, object: object, secret = SECRET) {
  const payload = JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object } });
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
  return webhook(
    new Request('http://localhost/api/stripe/webhook', {
      method: 'POST',
      body: payload,
      headers: { 'stripe-signature': signature },
    }),
  );
}

describe('passes follow the money', () => {
  it.each([
    [0, 'free'],
    [3000, 'free'],
    [3900, 'standard'],
    [6900, 'pro'],
  ] as const)('%i cents paid is %s', (cents, tier) => expect(tierForPaid(cents)).toBe(tier));
});

describe('test checkout', () => {
  it('records an order at the upgrade price and unlocks it once', async () => {
    const event = await seedEvent({ tier: 'standard' });
    const db = await getDb();
    await order(event.id, event.hostId, 'free', 'standard', 'cs_first');
    await markPaid('cs_first', 'pi_first');

    const url = await startCheckout(event, { id: event.hostId, email: 'a@example.com' }, 'pro', 'http://localhost:3000');
    const checkoutId = new URL(url).searchParams.get('checkout')!;
    const [pending] = await db.select().from(payments).where(eq(payments.checkoutId, checkoutId));
    expect(pending).toMatchObject({ amountCents: 3000, status: 'pending', provider: 'test' });

    expect((await markPaid(checkoutId, 'pi_second'))?.firstTime).toBe(true);
    expect((await markPaid(checkoutId, 'pi_second'))?.firstTime).toBe(false);
    expect(await readEvent(event.id)).toMatchObject({ tier: 'pro', stripePaymentId: 'pi_second' });
  });

  it('refuses to sell the same pass twice', async () => {
    const event = await seedEvent({ tier: 'pro' });
    await expect(
      startCheckout(event, { id: event.hostId, email: 'a@example.com' }, 'standard', 'http://localhost:3000'),
    ).rejects.toThrow(/not an upgrade/);
  });
});

describe('Stripe webhook', () => {
  beforeAll(() => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    process.env.STRIPE_WEBHOOK_SECRET = SECRET;
    resetConfig();
  });
  afterAll(() => {
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    resetConfig();
  });

  it('unlocks the pass on a paid checkout, and repeats are harmless', async () => {
    const event = await seedEvent();
    await order(event.id, event.hostId, 'free', 'standard', 'cs_paid');
    const session = { id: 'cs_paid', payment_status: 'paid', payment_intent: 'pi_paid' };
    expect((await send('checkout.session.completed', session)).status).toBe(200);
    expect((await send('checkout.session.completed', session)).status).toBe(200);
    expect(await readEvent(event.id)).toMatchObject({ tier: 'standard', stripePaymentId: 'pi_paid' });
  });

  it('waits for delayed payment methods to clear', async () => {
    const event = await seedEvent();
    await order(event.id, event.hostId, 'free', 'pro', 'cs_bank');
    await send('checkout.session.completed', { id: 'cs_bank', payment_status: 'unpaid', payment_intent: 'pi_bank' });
    expect((await readEvent(event.id)).tier).toBe('free');
    await send('checkout.session.async_payment_succeeded', { id: 'cs_bank', payment_status: 'paid', payment_intent: 'pi_bank' });
    expect((await readEvent(event.id)).tier).toBe('pro');
  });

  it('takes back only what was refunded', async () => {
    const event = await seedEvent();
    await order(event.id, event.hostId, 'free', 'standard', 'cs_a');
    await send('checkout.session.completed', { id: 'cs_a', payment_status: 'paid', payment_intent: 'pi_a' });
    await order(event.id, event.hostId, 'standard', 'pro', 'cs_b');
    await send('checkout.session.completed', { id: 'cs_b', payment_status: 'paid', payment_intent: 'pi_b' });
    expect((await readEvent(event.id)).tier).toBe('pro');

    await send('charge.refunded', { id: 'ch_b', refunded: false, payment_intent: 'pi_b' });
    expect((await readEvent(event.id)).tier).toBe('pro');
    await send('charge.refunded', { id: 'ch_b', refunded: true, payment_intent: 'pi_b' });
    expect(await readEvent(event.id)).toMatchObject({ tier: 'standard', stripePaymentId: 'pi_a' });
    await send('charge.refunded', { id: 'ch_a', refunded: true, payment_intent: 'pi_a' });
    expect((await readEvent(event.id)).tier).toBe('free');
  });

  it('rejects forged calls', async () => {
    const forged = await send('checkout.session.completed', { id: 'cs_paid', payment_status: 'paid' }, 'whsec_wrong');
    expect(forged.status).toBe(400);
    const unsigned = await webhook(new Request('http://localhost/x', { method: 'POST', body: '{}' }));
    expect(unsigned.status).toBe(400);
  });
});
