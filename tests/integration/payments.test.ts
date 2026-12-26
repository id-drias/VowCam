import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import Stripe from 'stripe';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as webhook } from '@/app/api/stripe/webhook/route';
import { BRAND } from '@/lib/brand';
import { TERMS_VERSION } from '@/lib/orders';
import { CURRENCY, PLANS, upgradePriceCents, type Tier } from '@/lib/plans';
import { getDb } from '@/server/db';
import { events, payments, users, type EventRow } from '@/server/db/schema';
import type { EmailMessage } from '@/server/email';
import { resetConfig } from '@/server/env';
import { deleteEvent } from '@/server/events/mutations';
import { setStripeClient, startCheckout } from '@/server/payments';
import { markPaid, markRefunded, passFromOrders } from '@/server/payments/ledger';
import { readEvent, seedEvent, withTestApp } from '../helpers/app';

withTestApp();

const SECRET = 'whsec_test';
const stripe = new Stripe('sk_test_123');
const agreed = { termsVersion: TERMS_VERSION, locale: 'en' as const, at: new Date() };

async function order(eventId: string, hostId: string, from: Tier, tier: Tier, checkoutId: string) {
  const db = await getDb();
  await db.insert(payments).values({
    eventId,
    hostId,
    provider: 'stripe',
    fromTier: from,
    tier,
    amountCents: upgradePriceCents(from, tier),
    currency: CURRENCY,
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

describe('passes follow the orders', () => {
  const steps = { S: ['free', 'standard'], P: ['free', 'pro'], U: ['standard', 'pro'] } as const;
  it.each([
    ['', 'free', 0],
    ['S', 'standard', 0],
    ['P', 'pro', 0],
    ['SU', 'pro', 0],
    ['US', 'pro', 0],
    ['U', 'free', 1],
    ['SS', 'standard', 1],
    ['SP', 'pro', 1],
    ['PS', 'pro', 1],
  ] as const)('%s ends on %s', (paid, tier, unneeded) => {
    const result = passFromOrders([...paid].map((step) => ({ fromTier: steps[step as 'S'][0] as Tier, tier: steps[step as 'S'][1] as Tier })));
    expect(result.tier).toBe(tier);
    expect(result.unneeded).toHaveLength(unneeded);
  });
});

describe('unfiltered copies', () => {
  it('are switched on by the pass that sells them, once, and off when it goes', async () => {
    const event = await seedEvent();
    const db = await getDb();
    const kept = async () => (await readEvent(event.id)).keepOriginals;
    await order(event.id, event.hostId, 'free', 'standard', 'cs_copies_1');
    await markPaid('cs_copies_1', 'pi_copies_1');
    expect(await kept()).toBe(false);
    await order(event.id, event.hostId, 'standard', 'pro', 'cs_copies_2');
    await markPaid('cs_copies_2', 'pi_copies_2');
    expect(await kept()).toBe(true);
    // The host does not want them. Another order for the same pass changes nothing about that.
    await db.update(events).set({ keepOriginals: false }).where(eq(events.id, event.id));
    await order(event.id, event.hostId, 'standard', 'pro', 'cs_copies_3');
    await markPaid('cs_copies_3', 'pi_copies_3');
    expect(await kept()).toBe(false);
    await db.update(events).set({ keepOriginals: true }).where(eq(events.id, event.id));
    for (const id of ['pi_copies_2', 'pi_copies_3']) await markRefunded(id);
    expect(await kept()).toBe(false);
  });
});

describe('test checkout', () => {
  it('records an order at the upgrade price and unlocks it once', async () => {
    const event = await seedEvent({ tier: 'standard' });
    const db = await getDb();
    await order(event.id, event.hostId, 'free', 'standard', 'cs_first');
    await markPaid('cs_first', 'pi_first');

    const url = await startCheckout(event, { id: event.hostId, email: 'a@example.com' }, 'pro', 'http://localhost:3000', agreed);
    const checkoutId = new URL(url).searchParams.get('checkout')!;
    const [pending] = await db.select().from(payments).where(eq(payments.checkoutId, checkoutId));
    expect(pending).toMatchObject({ amountCents: 3000, currency: 'eur', status: 'pending', provider: 'test' });

    expect((await markPaid(checkoutId, 'pi_second'))?.firstTime).toBe(true);
    expect((await markPaid(checkoutId, 'pi_second'))?.firstTime).toBe(false);
    expect(await readEvent(event.id)).toMatchObject({ tier: 'pro', stripePaymentId: 'pi_second' });
  });

  it('refuses to sell the same pass twice', async () => {
    const event = await seedEvent({ tier: 'pro' });
    await expect(
      startCheckout(event, { id: event.hostId, email: 'a@example.com' }, 'standard', 'http://localhost:3000', agreed),
    ).rejects.toThrow(/not an upgrade/);
  });
});

describe('after a price change', () => {
  const before = { standard: PLANS.standard.priceCents, pro: PLANS.pro.priceCents };
  afterEach(() => {
    PLANS.standard.priceCents = before.standard;
    PLANS.pro.priceCents = before.pro;
  });
  async function buy(eventId: string, tier: Tier) {
    const event = await readEvent(eventId);
    const url = await startCheckout(event, { id: event.hostId, email: 'a@example.com' }, tier, 'http://localhost:3000', agreed);
    return (await markPaid(new URL(url).searchParams.get('checkout')!, `pi_${eventId}_${tier}`))!.payment;
  }

  it.each([[4900, 8900], [2900, 4900]])('to %i and %i, an upgrade still leads to Pro and a refund back to Standard', async (standard, pro) => {
    const { id } = await seedEvent();
    await buy(id, 'standard');
    PLANS.standard.priceCents = standard;
    PLANS.pro.priceCents = pro;
    const upgrade = await buy(id, 'pro');
    expect(upgrade.amountCents).toBe(pro - standard);
    expect((await readEvent(id)).tier).toBe('pro');
    await markRefunded(upgrade.paymentId!);
    expect((await readEvent(id)).tier).toBe('standard');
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

/** Stripe's side of a checkout: opened by us, then paid, closed or left waiting for a bank. */
function fakeStripe() {
  const sessions = new Map<string, { id: string; url: string; status: string; payment_status: string; payment_intent: string; intent?: string }>();
  const client = {
    webhooks: stripe.webhooks,
    checkout: {
      sessions: {
        async create() {
          const id = `cs_${randomUUID()}`;
          const session = { id, url: `https://pay/${id}`, status: 'open', payment_status: 'unpaid', payment_intent: `pi_${id}` };
          sessions.set(id, session);
          return session;
        },
        async expire(id: string) {
          const session = sessions.get(id);
          if (session?.status !== 'open') throw new Error('Only open checkouts can be expired');
          session.status = 'expired';
          return session;
        },
        async retrieve(id: string) {
          const session = sessions.get(id);
          if (!session) throw Object.assign(new Error('No such checkout.session'), { code: 'resource_missing' });
          return { ...session, payment_intent: { id: session.payment_intent, status: session.intent ?? 'processing' } };
        },
      },
    },
  };
  return { sessions, client: client as unknown as Stripe };
}

describe('disputes', () => {
  const sent: EmailMessage[] = [];
  let mailFails = false;
  /** How Stripe sees each dispute right now, whatever its messages say. */
  const atStripe = new Map<string, object>();
  let complaints: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    process.env.STRIPE_WEBHOOK_SECRET = SECRET;
    process.env.RESEND_API_KEY = 're_test';
    process.env.EMAIL_FROM = 'VowCam <hello@example.org>';
    resetConfig();
    sent.length = 0;
    atStripe.clear();
    setStripeClient({ webhooks: stripe.webhooks, disputes: { retrieve: async (id: string) => atStripe.get(id)! } } as unknown as Stripe);
    mailFails = false;
    Object.assign(BRAND, { supportEmail: 'owner@example.org', hasSupportEmail: true });
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      if (mailFails) return new Response('down', { status: 500 });
      sent.push(JSON.parse(String(init.body)) as EmailMessage);
      return new Response('{}');
    });
    complaints = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    for (const name of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'RESEND_API_KEY', 'EMAIL_FROM']) delete process.env[name];
    resetConfig();
    setStripeClient(undefined);
    Object.assign(BRAND, { supportEmail: 'hello@example.com', hasSupportEmail: false });
    vi.unstubAllGlobals();
    complaints.mockRestore();
  });

  async function paidEvent(title: string) {
    const event = await seedEvent({ title });
    const intent = `pi_${event.id}`;
    await order(event.id, event.hostId, 'free', 'pro', `cs_${event.id}`);
    await (await getDb()).update(payments).set({ eventTitle: title, buyerEmail: 'nora@example.com' }).where(eq(payments.eventId, event.id));
    await markPaid(`cs_${event.id}`, intent);
    const dispute = (status: string, id = 'dp_1') => ({
      id, status, amount: 6900, currency: 'eur', reason: 'product_not_received', livemode: true, payment_intent: intent,
      evidence_details: { due_by: Date.UTC(2027, 6, 1) / 1000 },
    });
    return { event, dispute };
  }
  const message = (type: string) => (dispute: { id: string; payment_intent: string | null; evidence_details: object }) => {
    atStripe.set(dispute.id, dispute);
    return send(`charge.dispute.${type}`, dispute);
  };
  const [opened, updated, closed] = [message('created'), message('updated'), message('closed')];
  const subjects = () => sent.map((email) => email.subject.split(':')[0]);

  it('tells the owner in time to answer, once, and leaves the pass alone', async () => {
    const { event, dispute } = await paidEvent('Nora & <Sami>');
    expect((await opened(dispute('needs_response'))).status).toBe(200);
    await opened(dispute('needs_response'));
    expect((await readEvent(event.id)).tier).toBe('pro');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'owner@example.org', subject: 'Dispute opened: €69.00 for "Nora & <Sami>"' });
    for (const fact of ['1 Jul 2027', 'product not received', 'nora@example.com', `dashboard.stripe.com/payments/pi_${event.id}`]) expect(sent[0]!.text.replace('01 Jul', '1 Jul')).toContain(fact);
    expect(sent[0]!.html).not.toContain('<Sami>');
  });

  it('takes the pass back when the money is lost, whichever message comes first', async () => {
    const { event, dispute } = await paidEvent('Lost');
    await closed(dispute('lost'));
    await closed(dispute('lost'));
    // An old message catches up. Stripe still says it is lost.
    await send('charge.dispute.created', dispute('needs_response'));
    expect((await readEvent(event.id)).tier).toBe('free');
    expect(sent.map((email) => email.subject)).toEqual(['Dispute lost: €69.00 for "Lost"']);
  });

  it('keeps the pass when the owner wins, and hears about a second dispute', async () => {
    const { event, dispute } = await paidEvent('Won');
    await opened(dispute('needs_response'));
    await closed(dispute('won'));
    expect((await readEvent(event.id)).tier).toBe('pro');
    await opened(dispute('needs_response', 'dp_2'));
    expect(subjects()).toEqual(['Dispute opened', 'Dispute won', 'Dispute opened']);
  });

  it('gives the new deadline when a question from the bank becomes a dispute, and is quiet about steps in between', async () => {
    const { dispute } = await paidEvent('Inquiry');
    await opened(dispute('warning_needs_response'));
    await updated(dispute('warning_under_review'));
    await updated({ ...dispute('needs_response'), evidence_details: { due_by: Date.UTC(2027, 7, 15) / 1000 } });
    await updated(dispute('under_review'));
    expect(subjects()).toEqual(['Bank asks about', 'Dispute opened']);
    expect(sent[1]!.text).toContain('15 Aug 2027');
  });

  it('sends one email for two messages handled at once', async () => {
    const { event, dispute } = await paidEvent('At once');
    atStripe.set('dp_1', dispute('lost'));
    await Promise.all([send('charge.dispute.created', dispute('needs_response')), send('charge.dispute.closed', dispute('lost'))]);
    expect(subjects()).toEqual(['Dispute lost']);
    expect((await readEvent(event.id)).tier).toBe('free');
  });

  it('does not claim a pass is kept when it was refunded or its event is gone', async () => {
    const refunded = await paidEvent('Refunded first');
    await opened(refunded.dispute('warning_needs_response'));
    await send('charge.refunded', { id: 'ch', refunded: true, payment_intent: `pi_${refunded.event.id}` });
    await closed(refunded.dispute('warning_closed'));
    const gone = await paidEvent('Gone');
    await deleteEvent(await readEvent(gone.event.id));
    await opened(gone.dispute('needs_response', 'dp_9'));
    expect(sent.map((email) => email.text.split('\n\n')[1])).toEqual([
      'The event keeps the pass it paid for.',
      'The event no longer has the pass it paid for.',
      'Its event has been deleted.',
    ]);
  });

  it('asks Stripe to try again when the email does not go out, but takes the pass back all the same', async () => {
    const { event, dispute } = await paidEvent('Mail is down');
    mailFails = true;
    await expect(closed(dispute('lost'))).rejects.toThrow(/Resend/);
    expect((await readEvent(event.id)).tier).toBe('free');
    mailFails = false;
    await closed(dispute('lost'));
    expect(sent).toHaveLength(1);
  });

  it('logs what it cannot email: no address yet, or a payment that is not ours', async () => {
    const { dispute } = await paidEvent('Nobody home');
    Object.assign(BRAND, { hasSupportEmail: false });
    expect((await opened(dispute('needs_response'))).status).toBe(200);
    expect((await opened({ ...dispute('needs_response'), payment_intent: 'pi_unknown' })).status).toBe(200);
    expect((await opened({ ...dispute('needs_response'), payment_intent: null })).status).toBe(200);
    expect(sent).toEqual([]);
    expect(complaints).toHaveBeenCalledTimes(3);
  });
});

describe('checkouts of one event', () => {
  let fake: ReturnType<typeof fakeStripe>;
  let complaints: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    process.env.STRIPE_WEBHOOK_SECRET = SECRET;
    resetConfig();
    fake = fakeStripe();
    setStripeClient(fake.client);
    complaints = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    resetConfig();
    setStripeClient(undefined);
    complaints.mockRestore();
  });

  const start = async (event: EventRow, tier: Tier) => {
    const url = await startCheckout(await readEvent(event.id), { id: event.hostId, email: 'a@example.com' }, tier, 'http://localhost:3000', agreed);
    return { url, session: fake.sessions.get(url.split('/').at(-1)!)! };
  };
  const pay = async (session: { id: string; status: string; payment_status: string }) => {
    Object.assign(session, { status: 'complete', payment_status: 'paid' });
    expect((await send('checkout.session.completed', session)).status).toBe(200);
  };
  const orders = async (event: EventRow) => (await getDb()).select().from(payments).where(eq(payments.eventTitle, event.title)).orderBy(payments.createdAt);

  it('closes the first one when a second is opened', async () => {
    const event = await seedEvent({ title: 'Two tabs' });
    const first = await start(event, 'standard');
    const second = await start(event, 'pro');
    expect([first.session.status, second.session.status]).toEqual(['expired', 'open']);
    await pay(second.session);
    expect((await readEvent(event.id)).tier).toBe('pro');
    expect((await orders(event)).map((order) => order.status)).toEqual(['expired', 'paid']);
    expect(complaints).not.toHaveBeenCalled();
  });

  it('closes the others when one is paid', async () => {
    const event = await seedEvent({ title: 'Two at once' });
    const first = await start(event, 'standard');
    // Opened in the same instant, so neither saw the other.
    await order(event.id, event.hostId, 'free', 'pro', 'cs_twin');
    fake.sessions.set('cs_twin', { ...first.session, id: 'cs_twin', status: 'open' });
    await pay(first.session);
    expect(fake.sessions.get('cs_twin')!.status).toBe('expired');
  });

  it('does not sell again while a bank transfer is on its way, and picks up a payment whose message is late', async () => {
    const event = await seedEvent({ title: 'Slow bank' });
    const first = await start(event, 'standard');
    first.session.status = 'complete';
    const again = await start(event, 'pro');
    expect(again.url).toBe(`http://localhost:3000/dashboard/events/${event.id}/pass?checkout=${first.session.id}`);
    expect(fake.sessions.size).toBe(1);
  });

  it('sells again after a bank payment failed, even if that message never came', async () => {
    const event = await seedEvent({ title: 'Bank said no' });
    const first = await start(event, 'standard');
    Object.assign(first.session, { status: 'complete', intent: 'requires_payment_method' });
    expect((await start(event, 'standard')).session.status).toBe('open');
    expect((await orders(event)).map((order) => order.status)).toEqual(['expired', 'pending']);
  });

  it('sells on when an old order belongs to other keys, and still closes the rest', async () => {
    const event = await seedEvent({ title: 'New keys' });
    await order(event.id, event.hostId, 'free', 'standard', 'cs_test_from_before');
    const { session } = await start(event, 'standard');
    await start(event, 'pro');
    expect(session.status).toBe('expired');
  });

  it('leaves one checkout open when two people press the button together', async () => {
    const event = await seedEvent({ title: 'Both press' });
    await Promise.all([start(event, 'standard'), start(event, 'standard')]);
    expect([...fake.sessions.values()].filter((session) => session.status === 'open').length).toBeLessThanOrEqual(1);
  });

  it('closes the others as soon as a bank transfer is on its way', async () => {
    const event = await seedEvent({ title: 'Transfer first' });
    const { session } = await start(event, 'standard');
    await order(event.id, event.hostId, 'free', 'standard', 'cs_other');
    fake.sessions.set('cs_other', { ...session, id: 'cs_other' });
    session.status = 'complete';
    await send('checkout.session.completed', session);
    expect(fake.sessions.get('cs_other')!.status).toBe('expired');
    expect((await readEvent(event.id)).tier).toBe('free');
  });

  it('opens no checkout for an event deleted in the meantime', async () => {
    const event = await seedEvent({ title: 'Gone meanwhile' });
    const { sessions } = fake.client.checkout;
    const create = sessions.create;
    sessions.create = (async () => {
      await deleteEvent(event);
      return create({});
    }) as typeof create;
    await expect(start(event, 'standard')).rejects.toThrow('deleted');
    expect([...fake.sessions.values()].map((session) => session.status)).toEqual(['expired']);
  });

  it('keeps the pass and says what to refund when two are paid all the same', async () => {
    const event = await seedEvent({ title: 'Both paid' });
    await order(event.id, event.hostId, 'free', 'standard', 'cs_one');
    await order(event.id, event.hostId, 'free', 'standard', 'cs_two');
    for (const id of ['cs_one', 'cs_two']) fake.sessions.set(id, { id, url: '', status: 'complete', payment_status: 'paid', payment_intent: `pi_${id}` });
    await send('checkout.session.completed', fake.sessions.get('cs_one')!);
    await send('checkout.session.completed', fake.sessions.get('cs_two')!);
    // Two 'standard' passes used to add up to a 'pro' one.
    expect((await readEvent(event.id)).tier).toBe('standard');
    expect(complaints).toHaveBeenCalledWith(expect.stringContaining('pi_cs_two'), expect.anything());
  });

  it('counts money that arrives for an order it had given up on', async () => {
    const event = await seedEvent({ title: 'Late money' });
    const { session } = await start(event, 'standard');
    await send('checkout.session.expired', session);
    await pay(session);
    expect((await readEvent(event.id)).tier).toBe('standard');
  });

  it('closes checkouts and keeps the books when an event is deleted', async () => {
    const event = await seedEvent({ title: 'Called off' });
    await pay((await start(event, 'standard')).session);
    const { session } = await start(event, 'pro');
    await deleteEvent(await readEvent(event.id));
    expect(session.status).toBe('expired');
    expect(await orders(event)).toMatchObject([
      { status: 'paid', eventId: null, amountCents: 3900, buyerEmail: 'a@example.com' },
      { status: 'expired', eventId: null },
    ]);
  });

  it('records and reports a payment for an event that is gone', async () => {
    const event = await seedEvent({ title: 'Too late' });
    const { session } = await start(event, 'standard');
    session.status = 'complete'; // Paid a moment ago; Stripe's message is on its way.
    await deleteEvent(await readEvent(event.id));
    await pay(session);
    expect(await orders(event)).toMatchObject([{ status: 'paid', eventId: null, paymentId: session.payment_intent }]);
    expect(complaints).toHaveBeenCalledWith(expect.stringContaining(session.payment_intent), 'Its event was deleted.');
  });

  it('still deletes the event when Stripe does not answer, and keeps orders of a host who leaves', async () => {
    const event = await seedEvent({ title: 'Stripe is down' });
    await pay((await start(event, 'standard')).session);
    await start(event, 'pro');
    fake.client.checkout.sessions.expire = fake.client.checkout.sessions.retrieve = async () => {
      throw new Error('no answer');
    };
    await deleteEvent(await readEvent(event.id));
    const db = await getDb();
    expect(await db.select().from(events).where(eq(events.id, event.id))).toEqual([]);
    await db.delete(users).where(eq(users.id, event.hostId));
    expect((await orders(event)).map((order) => [order.status, order.hostId])).toEqual([['paid', null], ['pending', null]]);
  });
});
