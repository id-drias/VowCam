import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import Stripe from 'stripe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as webhook } from '@/app/api/stripe/webhook/route';
import type { BuyerLocale } from '@/i18n/buyer/locale';
import { BRAND } from '@/lib/brand';
import { TERMS_VERSION } from '@/lib/orders';
import type { Tier } from '@/lib/plans';
import { handedOverLocale } from '@/server/auth';
import { cleanUp } from '@/server/cleanup';
import { getDb } from '@/server/db';
import { payments, type EventRow, type PaymentRow } from '@/server/db/schema';
import type { EmailMessage } from '@/server/email';
import { signInEmail } from '@/server/email/templates';
import { resetConfig } from '@/server/env';
import { deleteEvent } from '@/server/events/mutations';
import { deleteMedia } from '@/server/media/mutations';
import { confirmStripeCheckout, invoiceUrl, lacksSeller, setStripeClient, startCheckout, stripeClient } from '@/server/payments';
import { canWithdraw, getOrder, hasOpenWithdrawal, listOrders, refundsInFull, withdraw } from '@/server/payments/orders';
import { createHost, readEvent, seedEvent, withTestApp } from '../helpers/app';
import { joinAs, phone } from '../helpers/guest';

withTestApp();

const SECRET = 'whsec_test';
const signer = new Stripe('sk_test_123');
const DAY = 24 * 60 * 60_000;
const ENV = { STRIPE_SECRET_KEY: 'sk_test_123', STRIPE_WEBHOOK_SECRET: SECRET, RESEND_API_KEY: 're_test', EMAIL_FROM: 'VowCam <hello@example.org>', APP_URL: 'https://app.example.org' };
const NORA = { name: 'Nora Benali', email: 'nora@example.com' };

type Session = Record<string, unknown> & { id: string };
let sessions: Map<string, Session>;
let refunds: { payment_intent: string }[];
let sent: EmailMessage[];
let mailFails: boolean;
let refundFails: false | Error;
let refundStatus: string;
let complaints: ReturnType<typeof vi.spyOn>;
const brand = { ...BRAND };

beforeEach(() => {
  Object.assign(process.env, ENV);
  resetConfig();
  [sessions, refunds, sent, mailFails, refundFails, refundStatus] = [new Map(), [], [], false, false, 'succeeded'];
  setStripeClient({
    webhooks: signer.webhooks,
    checkout: {
      sessions: {
        create: async (params: object) => {
          const id = `cs_${randomUUID()}`;
          const session = { ...params, id, url: `https://pay/${id}`, status: 'open', payment_status: 'unpaid', payment_intent: `pi_${id}` };
          sessions.set(id, session);
          return session;
        },
        expire: async (id: string) => Object.assign(sessions.get(id)!, { status: 'expired' }),
        retrieve: async (id: string) => sessions.get(id),
      },
    },
    refunds: {
      create: async (params: { payment_intent: string }) => {
        if (refundFails) throw refundFails;
        if (refundStatus !== 'failed') refunds.push(params);
        return { status: refundStatus };
      },
    },
  } as unknown as Stripe);
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    if (mailFails) return new Response('down', { status: 500 });
    sent.push(JSON.parse(String(init.body)) as EmailMessage);
    return new Response('{}');
  });
  Object.assign(BRAND, { legalName: 'Dupont Studio', legalAddress: '1 rue de la Paix, Paris', supportEmail: 'owner@example.org', hasSupportEmail: true });
  complaints = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  for (const name of ['TAX_NOTE', 'STRIPE_PROMOTION_CODES', ...Object.keys(ENV)]) delete process.env[name];
  process.env.APP_URL = 'http://localhost:3000';
  resetConfig();
  setStripeClient(undefined);
  Object.assign(BRAND, brand);
  vi.unstubAllGlobals();
  complaints.mockRestore();
});

const stripeSessions = () => stripeClient().checkout.sessions as unknown as { expire: (id: string) => Promise<unknown> };

async function send(type: string, object: object) {
  const payload = JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object } });
  const signature = signer.webhooks.generateTestHeaderString({ payload, secret: SECRET });
  return webhook(new Request('http://localhost/x', { method: 'POST', body: payload, headers: { 'stripe-signature': signature } }));
}

async function checkout(event: EventRow, tier: Tier, locale: BuyerLocale = 'en'): Promise<Session> {
  const url = await startCheckout(await readEvent(event.id), { id: event.hostId, email: NORA.email }, tier, 'https://app.example.org', { termsVersion: TERMS_VERSION, locale, at: new Date() });
  return sessions.get(url.split('/').at(-1)!)!;
}
async function buy(event: EventRow, tier: Tier, facts: object = {}, locale: BuyerLocale = 'en'): Promise<PaymentRow> {
  const session = Object.assign(await checkout(event, tier, locale), { status: 'complete', payment_status: 'paid', ...facts });
  expect((await send('checkout.session.completed', session)).status).toBe(200);
  return (await order(session.id))!;
}
const order = async (checkoutId: string) => (await (await getDb()).select().from(payments).where(eq(payments.checkoutId, checkoutId)))[0];
const paidDaysAgo = async (payment: PaymentRow, days: number) =>
  (await getDb()).update(payments).set({ paidAt: new Date(Date.now() - days * DAY) }).where(eq(payments.id, payment.id));
async function takePhoto(event: EventRow): Promise<string> {
  const { body } = await joinAs(event);
  return (await phone(event, body.token).shoot()).mediaId!;
}
const to = (address: string) => sent.filter((email) => email.to === address);
const bride = () => to(NORA.email);
const owner = () => to('owner@example.org');

describe('the checkout at Stripe', () => {
  it('charges exactly the price, asks for the address, and makes an invoice that names the seller', async () => {
    const session = await checkout(await seedEvent(), 'standard');
    expect(session).toMatchObject({
      billing_address_collection: 'required',
      adaptive_pricing: { enabled: false },
      line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: 3900, tax_behavior: 'inclusive' } }],
      invoice_creation: { enabled: true, invoice_data: { footer: 'Dupont Studio · 1 rue de la Paix, Paris · owner@example.org' } },
    });
    expect(session).not.toHaveProperty('allow_promotion_codes');
    expect(await order(session.id)).toMatchObject({ termsVersion: TERMS_VERSION, consentedAt: expect.any(Date), status: 'pending' });
  });

  it('says about VAT what the accountant said, and nothing before that', async () => {
    const event = await seedEvent();
    await buy(event, 'standard');
    expect(bride()[0]!.text).not.toMatch(/VAT|TVA/);
    process.env.TAX_NOTE = 'TVA non applicable, art. 293 B du CGI';
    resetConfig();
    const other = await seedEvent();
    const session = await checkout(other, 'standard');
    expect(session.invoice_creation).toMatchObject({ invoice_data: { footer: expect.stringMatching(/\nTVA non applicable, art\. 293 B du CGI$/) } });
    await buy(other, 'standard');
    expect(bride()[1]!.text).toContain('€39, once. TVA non applicable, art. 293 B du CGI');
  });

  it('takes promotion codes when they are switched on, and books what was really paid', async () => {
    process.env.STRIPE_PROMOTION_CODES = 'true';
    resetConfig();
    const event = await seedEvent();
    expect(await checkout(event, 'pro')).toMatchObject({ allow_promotion_codes: true });
    const payment = await buy(event, 'pro', { amount_total: 4900, customer_details: { address: { country: 'BE' } } });
    expect(payment).toMatchObject({ amountCents: 4900, buyerCountry: 'BE' });
    expect((await readEvent(event.id)).tier).toBe('pro');
    expect(bride()[0]!.text).toContain('Paid: €49');
  });

  it('takes no real money for a seller nobody can see', async () => {
    const event = await seedEvent();
    process.env.STRIPE_SECRET_KEY = 'sk_live_123';
    resetConfig();
    expect(lacksSeller()).toBe(true);
    await expect(checkout(event, 'standard')).rejects.toThrow('NEXT_PUBLIC_LEGAL_NAME');
    Object.assign(BRAND, { canSell: true });
    expect(lacksSeller()).toBe(false);
  });

  it('finds the invoice of an order', async () => {
    const payment = await buy(await seedEvent(), 'standard', { invoice: { hosted_invoice_url: 'https://invoice/1' } });
    expect(await invoiceUrl(payment)).toBe('https://invoice/1');
    sessions.get(payment.checkoutId!)!.invoice = null;
    expect(await invoiceUrl(payment)).toBeNull();
    expect(await invoiceUrl({ provider: 'test', checkoutId: 'test_1' })).toBeNull();
  });
});

describe('the confirmation', () => {
  it('holds the whole contract, and goes out once', async () => {
    const event = await seedEvent({ title: 'Nora & <Sami>' });
    const payment = await buy(event, 'pro');
    await send('checkout.session.completed', sessions.get(payment.checkoutId!)!);
    await confirmStripeCheckout(payment.checkoutId!);
    await cleanUp();
    expect(bride()).toHaveLength(1);
    const [email] = bride();
    for (const part of ['Weekend Estate pass', 'Nora & <Sami>', 'Paid: €69', 'Unlimited guests', 'unlimited photos', 'Dupont Studio', '1 rue de la Paix', 'I have read and accept the terms', 'Please start my pass right away', 'Withdraw from contract here', 'https://app.example.org/dashboard/orders', 'WHAT NOBODY MAY UPLOAD', 'You may use this form']) {
      expect(email!.text).toContain(part);
    }
    expect(email!.html).not.toContain('<Sami>');
  });

  it('is sent later when the mail server is down, and the pass does not wait for it', async () => {
    mailFails = true;
    const event = await seedEvent();
    await buy(event, 'standard');
    expect((await readEvent(event.id)).tier).toBe('standard');
    mailFails = false;
    await cleanUp();
    await cleanUp();
    expect(bride()).toHaveLength(1);
  });
});

describe('an order in French', () => {
  /** Whole words, also next to an accent: "passée" is French. */
  const ENGLISH = /(?<!\p{L})(the|you|your|pass|withdraw)(?!\p{L})/iu;
  /** Text as people read it, whatever kind of space is in it. */
  const plain = (text: string) => text.replaceAll('\u00a0', ' ');

  it('is in French at Stripe, on the invoice, and in the contract', async () => {
    const event = await seedEvent({ title: 'Zoé & Sami' });
    const payment = await buy(event, 'standard', {}, 'fr');
    const session = sessions.get(payment.checkoutId!)!;
    expect(session).toMatchObject({ locale: 'fr', invoice_creation: { invoice_data: { description: expect.stringMatching(/^Commande VC-/) } } });
    expect(plain(JSON.stringify(session.line_items))).toContain('Formule Signature, VowCam');
    expect(plain(JSON.stringify(session.line_items))).toContain('Pour « Zoé & Sami »');
    expect(payment.locale).toBe('fr');

    const [email] = bride();
    expect(plain(email!.subject)).toMatch(/^Votre commande VC-\w{8} : formule Signature de VowCam$/);
    for (const part of ['« Zoé & Sami » a désormais la formule Signature', 'Payé : 39 €, en une seule fois', '150 invités', '50 Go', 'Vendu par :\nDupont Studio', 'J’ai lu et j’accepte les conditions générales', 'Je demande que ma formule commence tout de suite', 'appuyez sur « Renoncer au contrat ici »', 'https://app.example.org/dashboard/orders', 'CHANGER D’AVIS', 'Je vous notifie par la présente ma rétractation']) {
      expect(plain(email!.text)).toContain(part);
    }
    // Nothing of the English one is left in it.
    expect(email!.text).not.toMatch(ENGLISH);
    expect(email!.html).toMatch(/^<div lang="fr">/);
  });

  it('is withdrawn from in French, and the owner hears which language to answer in', async () => {
    const event = await seedEvent({ title: 'Zoé & Sami' });
    const base = await buy(event, 'standard', {}, 'fr');
    const upgrade = await buy(event, 'pro', {}, 'fr');
    expect(plain(JSON.stringify(sessions.get(upgrade.checkoutId!)!.line_items))).toContain('qui avait la formule Signature');
    await takePhoto(event);
    sent.length = 0;
    await withdraw(base.id, event.hostId, NORA);
    const [proof] = bride();
    expect(plain(proof!.subject)).toMatch(/^Nous avons reçu votre rétractation/);
    for (const part of ['Moi, Nora Benali, je renonce à mon contrat avec Dupont Studio pour :', 'formule Signature de VowCam', 'formule Week-end au domaine de VowCam', '(heure de Paris)', 'dans les 14 jours']) expect(plain(proof!.text)).toContain(part);
    expect(proof!.text).not.toMatch(ENGLISH);
    expect(owner()[0]!.text).toContain('write to the buyer in French, and refund');
    expect(owner()[0]!.text).toContain('VowCam Signature pass');
    for (const { paymentId } of [upgrade, base]) await send('charge.refunded', { id: 'ch', refunded: false, payment_intent: paymentId });
    expect((await readEvent(event.id)).tier).toBe('free');
  });

  it('that bought nothing says so in French', async () => {
    const event = await seedEvent();
    const [first, second] = [await checkout(event, 'standard', 'fr'), await checkout(event, 'standard', 'fr')];
    for (const session of [second, first]) await send('checkout.session.completed', Object.assign(session, { status: 'complete', payment_status: 'paid' }));
    expect(bride().map((email) => plain(email.subject))).toEqual([expect.stringMatching(/^Votre commande/), expect.stringMatching(/^Votre paiement VC-\w{8} vous est remboursé$/)]);
  });
});

describe('the sign-in email', () => {
  it('goes by the website people came from', () => {
    const link = (back: string) => `https://app.example.org/api/auth/magic-link/verify?token=x&callbackURL=${encodeURIComponent(back)}`;
    expect(handedOverLocale(link('/dashboard/new?title=A&lang=fr'))).toBe('fr');
    for (const back of ['/dashboard', '/dashboard/new?lang=de', 'http://[']) expect(handedOverLocale(link(back))).toBeNull();
  });

  it('speaks the language of the browser that asked for it', () => {
    const [english, french] = [signInEmail('a@example.com', 'https://x/?a=1&b=2', 'en'), signInEmail('a@example.com', 'https://x/?a=1&b=2', 'fr')];
    expect(english).toMatchObject({ subject: 'Sign in to VowCam', html: expect.stringContaining('<html lang="en">') });
    expect(french).toMatchObject({ subject: 'Connexion à VowCam', html: expect.stringContaining('<html lang="fr">') });
    for (const { text, html } of [english, french]) {
      expect(text).toContain('https://x/?a=1&b=2');
      expect(html).toContain('href="https://x/?a=1&amp;b=2"');
    }
  });
});

describe('money that bought nothing', () => {
  it('is not confirmed as a pass, and the owner hears what to refund', async () => {
    const event = await seedEvent({ title: 'Deleted while paying' });
    const session = Object.assign(await checkout(event, 'standard'), { status: 'complete', payment_status: 'paid' });
    // Stripe has the money, but its message comes after the event is gone.
    const { expire } = stripeSessions();
    stripeSessions().expire = async () => Promise.reject(new Error('already complete'));
    await deleteEvent(await readEvent(event.id));
    stripeSessions().expire = expire;
    await send('checkout.session.completed', session);
    expect(bride().map((email) => email.subject)).toEqual([expect.stringContaining('goes back to you')]);
    expect(owner()[0]).toMatchObject({ subject: expect.stringContaining('Payment to refund, please act'), text: expect.stringContaining('Refund all of it') });
    // The buyer need not wait for that, however long ago it was.
    const payment = (await order(session.id))!;
    await paidDaysAgo(payment, 40);
    expect(await withdraw(payment.id, event.hostId, NORA)).toBe(true);
    expect(refunds).toHaveLength(1);
  });
});

describe('withdrawing', () => {
  it('pays everything back at once while nothing has been used, and proves it to the buyer', async () => {
    const event = await seedEvent({ title: 'Changed our minds' });
    // Photos from before the order do not count.
    await takePhoto(event);
    const payment = await buy(event, 'standard');
    sent.length = 0;
    expect(await withdraw(payment.id, event.hostId, { name: 'Nora Benali', email: 'other@example.com' })).toBe(true);
    expect(refunds).toEqual([{ payment_intent: payment.paymentId, reason: 'requested_by_customer' }]);
    expect((await readEvent(event.id)).tier).toBe('free');
    expect(await order(payment.checkoutId!)).toMatchObject({ status: 'refunded', withdrawnName: 'Nora Benali', withdrawnAt: expect.any(Date) });

    const [proof] = to('other@example.com');
    expect(proof!.text).toMatch(/on \d+ \w+ \d{4}, \d\d:\d\d Paris time/);
    for (const part of ['I, Nora Benali, withdraw', 'Dupont Studio', 'Signature pass', 'Changed our minds', 'all of it back: €39']) expect(proof!.text).toContain(part);
    expect(owner().map((email) => email.subject.split(':')[0])).toEqual(['Withdrawal']);
    // Stripe's own message about the refund comes later and changes nothing.
    expect((await send('charge.refunded', { id: 'ch', refunded: true, payment_intent: payment.paymentId })).status).toBe(200);
  });

  it('counts once, however often the button is pressed', async () => {
    const event = await seedEvent();
    const payment = await buy(event, 'standard');
    sent.length = 0;
    await Promise.all([1, 2, 3].map(() => withdraw(payment.id, event.hostId, NORA)));
    expect(await withdraw(payment.id, event.hostId, NORA)).toBe(false);
    expect([refunds.length, bride().length, owner().length]).toEqual([1, 1, 1]);
  });

  it('leaves the fair share to the owner once photos have arrived, even if they were deleted since', async () => {
    const event = await seedEvent();
    const payment = await buy(event, 'standard');
    await deleteMedia(event.id, [await takePhoto(event)]);
    sent.length = 0;
    expect(await withdraw(payment.id, event.hostId, NORA)).toBe(true);
    expect(refunds).toEqual([]);
    expect((await readEvent(event.id)).tier).toBe('standard');
    expect(bride()[0]!.text).toContain('we work out the share');
    expect(owner()[0]!.subject).toContain('Withdrawal, please act');

    // The owner refunds a part in Stripe, which ends the order.
    await send('charge.refunded', { id: 'ch', refunded: false, payment_intent: payment.paymentId });
    expect((await readEvent(event.id)).tier).toBe('free');
    await cleanUp();
    expect(refunds).toEqual([]);
  });

  it('takes the upgrade along with the pass it builds on, but not the other way round', async () => {
    const event = await seedEvent();
    const base = await buy(event, 'standard');
    const upgrade = await buy(event, 'pro');
    await withdraw(upgrade.id, event.hostId, NORA);
    expect((await readEvent(event.id)).tier).toBe('standard');
    const again = await buy(event, 'pro');
    sent.length = 0;
    await withdraw(base.id, event.hostId, NORA);
    expect((await readEvent(event.id)).tier).toBe('free');
    expect(refunds.map((refund) => refund.payment_intent)).toEqual([upgrade.paymentId, again.paymentId, base.paymentId]);
    expect(bride()).toHaveLength(1);
    expect(bride()[0]!.text).toContain('€69');
  });

  it('is possible for 14 days, and after that only while nothing has been used', async () => {
    const [used, unused] = [await seedEvent(), await seedEvent()];
    const [first, second] = [await buy(used, 'standard'), await buy(unused, 'standard')];
    const open = async (payment: PaymentRow, event: EventRow) => canWithdraw((await getOrder(payment.id, event.hostId))!);
    await paidDaysAgo(first, 13);
    await takePhoto(used);
    expect(await open(first, used)).toBe(true);
    for (const payment of [first, second]) await paidDaysAgo(payment, 40);
    expect([await open(first, used), await open(second, unused)]).toEqual([false, true]);
    expect(await withdraw(first.id, used.hostId, NORA)).toBe(false);
    expect(await withdraw(second.id, unused.hostId, NORA)).toBe(true);
    expect(refunds).toHaveLength(1);
  });

  it('keeps the promise after the event was deleted: everything back if no photo ever arrived', async () => {
    const [calledOff, held] = [await seedEvent(), await seedEvent()];
    const [unused, used] = [await buy(calledOff, 'pro'), await buy(held, 'pro')];
    await takePhoto(held);
    for (const event of [calledOff, held]) await deleteEvent(await readEvent(event.id));
    const kept = async (payment: PaymentRow, event: EventRow) => (await getOrder(payment.id, event.hostId))!;
    expect(refundsInFull(await kept(used, held))).toBe(false);
    for (const payment of [unused, used]) await paidDaysAgo(payment, 40);
    expect(canWithdraw(await kept(used, held))).toBe(false);
    expect(await withdraw(unused.id, calledOff.hostId, NORA)).toBe(true);
    expect(refunds.map((refund) => refund.payment_intent)).toEqual([unused.paymentId]);
    expect(await order(unused.checkoutId!)).toMatchObject({ status: 'refunded' });
  });

  it('sells no upgrade on a pass that is on its way out', async () => {
    const event = await seedEvent();
    const base = await buy(event, 'standard');
    await takePhoto(event);
    const openTab = await checkout(event, 'pro');
    await withdraw(base.id, event.hostId, NORA);
    expect(openTab.status).toBe('expired');
    expect(await hasOpenWithdrawal(event.id)).toBe(true);
    await expect(checkout(event, 'pro')).rejects.toThrow('withdrawn');
    await send('charge.refunded', { id: 'ch', refunded: false, payment_intent: base.paymentId });
    expect((await buy(event, 'pro')).amountCents).toBe(6900);
    expect((await readEvent(event.id)).tier).toBe('pro');
  });

  it('leaves a real upgrade alone when a second order for the same pass is withdrawn', async () => {
    const event = await seedEvent();
    const first = await buy(event, 'standard');
    const db = await getDb();
    const { id: _, checkoutId: __, paymentId: ___, ...copy } = first;
    const [double] = await db.insert(payments).values({ ...copy, checkoutId: 'cs_double', paymentId: 'pi_double', paidAt: new Date() }).returning();
    await buy(event, 'pro');
    expect(await order('cs_double')).toMatchObject({ boughtNothing: true });
    await withdraw(double!.id, event.hostId, NORA);
    expect(refunds.map((refund) => refund.payment_intent)).toEqual(['pi_double']);
    expect((await readEvent(event.id)).tier).toBe('pro');
  });

  it('ends an order that a code made free, although there is nothing to refund', async () => {
    const event = await seedEvent();
    const payment = await buy(event, 'standard', { payment_status: 'no_payment_required', payment_intent: null, amount_total: 0 });
    expect(payment).toMatchObject({ status: 'paid', amountCents: 0, paymentId: null });
    await takePhoto(event);
    sent.length = 0;
    await withdraw(payment.id, event.hostId, NORA);
    expect(refunds).toEqual([]);
    expect((await readEvent(event.id)).tier).toBe('free');
    expect(bride()[0]!.text).toContain('nothing to pay back');
  });

  it('is only for the host who ordered, and only for orders that were paid', async () => {
    const event = await seedEvent();
    const payment = await buy(event, 'standard');
    const stranger = await createHost();
    expect(await getOrder(payment.id, stranger.id)).toBeNull();
    expect(await withdraw(payment.id, stranger.id, NORA)).toBe(false);
    expect(await withdraw('not-an-id', event.hostId, NORA)).toBe(false);
    const open = (await order((await checkout(event, 'pro')).id))!;
    expect(await withdraw(open.id, event.hostId, NORA)).toBe(false);
    expect(await listOrders(event.hostId)).toHaveLength(1);
    expect(refunds).toEqual([]);
  });

  it('counts from the moment it was sent when Stripe or the mail server is down, and is finished later', async () => {
    const event = await seedEvent();
    const payment = await buy(event, 'standard');
    sent.length = 0;
    [refundFails, mailFails] = [new Error('no answer'), true];
    expect(await withdraw(payment.id, event.hostId, NORA)).toBe(true);
    expect(await order(payment.checkoutId!)).toMatchObject({ status: 'paid', refundDue: true, withdrawnAt: expect.any(Date), withdrawalSentAt: null });
    mailFails = false;
    await cleanUp();
    expect(bride()).toHaveLength(1);
    refundFails = Object.assign(new Error('done before'), { code: 'charge_already_refunded' });
    await cleanUp();
    await cleanUp();
    expect((await readEvent(event.id)).tier).toBe('free');
    expect(bride()).toHaveLength(1);
  });

  it('tells the owner later when the mail was down, and reminds them before the time is up', async () => {
    const event = await seedEvent();
    const payment = await buy(event, 'standard');
    await takePhoto(event);
    sent.length = 0;
    mailFails = true;
    await withdraw(payment.id, event.hostId, NORA);
    mailFails = false;
    await cleanUp();
    await cleanUp();
    expect(owner().map((email) => email.subject.split(':')[0])).toEqual(['Withdrawal, please act']);
    for (const days of [8, 10, 11]) await cleanUp(new Date(Date.now() + days * DAY));
    expect(owner().map((email) => email.subject.split(':')[0])).toEqual(['Withdrawal, please act', 'Reminder']);
    expect(owner()[1]!.text).toContain('npm run order -- close VC-');
  });

  it('does not lose an email when a server dies while sending it', async () => {
    const event = await seedEvent();
    mailFails = true;
    const payment = await buy(event, 'standard');
    mailFails = false;
    const claim = async (minutes: number) => (await getDb()).update(payments).set({ mailClaimedAt: new Date(Date.now() - minutes * 60_000) }).where(eq(payments.id, payment.id));
    await claim(1);
    await cleanUp();
    expect(bride()).toEqual([]); // Somebody may still be at it.
    await claim(10);
    await cleanUp();
    expect(bride()).toHaveLength(1);
  });

  it('sends no late confirmation for an order that has ended since', async () => {
    const event = await seedEvent();
    mailFails = true;
    const payment = await buy(event, 'standard');
    mailFails = false;
    await withdraw(payment.id, event.hostId, NORA);
    await cleanUp();
    expect(bride().map((email) => email.subject)).toEqual([expect.stringContaining('We received your withdrawal')]);
  });

  it('does not believe a refund that Stripe says has failed, and reports one that a bank sends back', async () => {
    const event = await seedEvent();
    const payment = await buy(event, 'standard');
    refundStatus = 'failed';
    await withdraw(payment.id, event.hostId, NORA);
    expect(await order(payment.checkoutId!)).toMatchObject({ status: 'paid' });
    refundStatus = 'pending';
    await cleanUp();
    expect(await order(payment.checkoutId!)).toMatchObject({ status: 'refunded' });
    expect((await send('refund.failed', { id: 're_1', payment_intent: payment.paymentId, failure_reason: 'lost_or_stolen_card' })).status).toBe(200);
    expect(owner().at(-1)!.subject).toContain('A refund came back');
  });

  it('does not take a pass back for a goodwill refund', async () => {
    const event = await seedEvent();
    const payment = await buy(event, 'standard');
    await send('charge.refunded', { id: 'ch', refunded: false, payment_intent: payment.paymentId });
    expect((await readEvent(event.id)).tier).toBe('standard');
  });
});
