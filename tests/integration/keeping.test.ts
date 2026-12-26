import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import type Stripe from 'stripe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as report } from '@/app/api/e/[slug]/media/[mediaId]/report/route';
import { GET as gallery } from '@/app/api/e/[slug]/media/route';
import { BRAND } from '@/lib/brand';
import { limitsNear } from '@/lib/limits';
import type { Tier } from '@/lib/plans';
import { reportNumber } from '@/lib/reports';
import { keptUntil } from '@/lib/retention';
import { deleteAccount } from '@/server/auth/delete-account';
import { cleanUp, tellHosts } from '@/server/cleanup';
import { getDb } from '@/server/db';
import { events, mediaItems, outbox, payments, reports, sessions, users, type EventRow, type NewEventRow } from '@/server/db/schema';
import type { EmailMessage } from '@/server/email';
import { resetConfig } from '@/server/env';
import { eventFormValues } from '@/server/events/form-values';
import { parseEventForm } from '@/server/events/input';
import { deleteEvent, revealNow, updateEvent } from '@/server/events/mutations';
import { tellCreated, tellDeveloped } from '@/server/events/notices';
import { getEventStats } from '@/server/events/queries';
import { deletedOn, letGoOfOldEvents } from '@/server/events/retention';
import { deleteMedia, flagMedia } from '@/server/media/mutations';
import { listForHost, openHostGallery } from '@/server/media/queries';
import { keepReported } from '@/server/media/reports';
import { setStripeClient } from '@/server/payments';
import { withdraw, withdrawWithoutAccount } from '@/server/payments/orders';
import { getStorage } from '@/server/storage';
import { createHost, readEvent, seedEvent, withTestApp } from '../helpers/app';
import { joinAs, phone } from '../helpers/guest';

withTestApp();

const DAY = 24 * 60 * 60_000;
const ENV = { RESEND_API_KEY: 're_test', EMAIL_FROM: 'VowCam <hello@example.org>', APP_URL: 'https://app.example.org' };
const brand = { ...BRAND };
let sent: EmailMessage[];
let mailFails: boolean;
let complaints: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  Object.assign(process.env, ENV);
  resetConfig();
  [sent, mailFails] = [[], false];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    if (mailFails) return new Response('down', { status: 500 });
    sent.push(JSON.parse(String(init.body)) as EmailMessage);
    return new Response('{}');
  });
  Object.assign(BRAND, { supportEmail: 'owner@example.org', hasSupportEmail: true });
  complaints = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  for (const name of Object.keys(ENV)) delete process.env[name];
  process.env.APP_URL = 'http://localhost:3000';
  resetConfig();
  Object.assign(BRAND, brand);
  vi.unstubAllGlobals();
  complaints.mockRestore();
  // Every test starts with nothing on its way.
  const db = await getDb();
  await db.delete(events);
  await db.delete(outbox);
});

const today = new Date();
const daysAgo = (days: number, from = today) => new Date(from.getTime() - days * DAY);
const dateOf = (date: Date) => date.toISOString().slice(0, 10);
/** An event that took place so many days ago, and was made before that. */
const past = (days: number, overrides: Partial<NewEventRow> = {}) => seedEvent({ eventDate: dateOf(daysAgo(days)), createdAt: daysAgo(days + 30), revealAt: null, ...overrides });
const emailOf = async (event: EventRow) => (await (await getDb()).select().from(users).where(eq(users.id, event.hostId)))[0]!.email;
const to = (address: string) => sent.filter((email) => email.to === address);
const exists = async (id: string) => (await (await getDb()).select().from(events).where(eq(events.id, id))).length === 1;
async function shoot(event: EventRow): Promise<{ mediaId: string; token: string }> {
  const { body } = await joinAs(event);
  return { mediaId: (await phone(event, body.token).shoot()).mediaId!, token: body.token };
}
const keysOf = async (mediaId: string) => (await (await getDb()).select().from(mediaItems).where(eq(mediaItems.id, mediaId)))[0]!.storageKey;

describe('how long photos stay', () => {
  it('counts from the event, or from when it was made or develops if that is later', () => {
    const base = { eventDate: '2027-06-12', createdAt: new Date('2027-01-01T00:00:00Z'), revealAt: null };
    expect(dateOf(keptUntil({ ...base, tier: 'free' }))).toBe('2027-07-13');
    expect(dateOf(keptUntil({ ...base, tier: 'standard' }))).toBe('2028-06-13');
    expect(dateOf(keptUntil({ ...base, tier: 'free', createdAt: new Date('2027-08-01T00:00:00Z') }))).toBe('2027-08-31');
    // A surprise for the first anniversary is still there to be seen.
    expect(dateOf(keptUntil({ ...base, tier: 'free', revealAt: new Date('2028-06-12T10:00:00Z') }))).toBe('2028-07-12');
  });

  it('warns the host 14 days before, deletes only after that, and leaves nothing in storage', async () => {
    const event = await past(17);
    const { mediaId } = await shoot(event);
    const key = await keysOf(mediaId);
    const ends = keptUntil(event);
    expect(await letGoOfOldEvents(daysAgo(14.5, ends))).toBe(0);
    expect(sent).toEqual([]);

    const warnedAt = daysAgo(13.9, ends);
    await letGoOfOldEvents(warnedAt);
    await letGoOfOldEvents(daysAgo(10, ends));
    const mail = to(await emailOf(event));
    expect(mail).toHaveLength(1);
    expect(mail[0]!.subject).toMatch(/download your photos before \d+ \w+ \d{4}$/);
    for (const part of [event.title, `/dashboard/events/${event.id}/gallery`, 'With the Signature pass']) expect(mail[0]!.text).toContain(part);

    // Sent a moment ago by the real clock, so the time runs from there.
    const sentAt = (await (await getDb()).select().from(outbox).where(eq(outbox.eventId, event.id)))[0]!.sentAt!;
    expect(await letGoOfOldEvents(daysAgo(-13.9, sentAt))).toBe(0);
    expect(await exists(event.id)).toBe(true);
    expect(await letGoOfOldEvents(daysAgo(-14.1, sentAt))).toBe(1);
    expect(await exists(event.id)).toBe(false);
    expect(await getStorage().head(key)).toBeNull();
  });

  it('deletes nothing as long as the warning could not be sent, however late it is', async () => {
    const event = await past(400);
    mailFails = true;
    await letGoOfOldEvents(today);
    expect(await letGoOfOldEvents(daysAgo(-60))).toBe(0);
    await tellHosts(daysAgo(-60));
    expect(await exists(event.id)).toBe(true);
    mailFails = false;
    await tellHosts(daysAgo(-60));
    expect(to(await emailOf(event))).toHaveLength(1);
    expect(await letGoOfOldEvents(daysAgo(-1))).toBe(0);
    expect(await letGoOfOldEvents(daysAgo(-15))).toBe(1);
  });

  it('keeps an event that got a bigger pass or a later date, and warns again when that time comes', async () => {
    const [upgraded, moved] = [await past(25), await past(25)];
    await letGoOfOldEvents(today);
    expect(sent).toHaveLength(2);
    const db = await getDb();
    await db.update(events).set({ tier: 'standard' }).where(eq(events.id, upgraded.id));
    await db.update(events).set({ eventDate: dateOf(daysAgo(-100)) }).where(eq(events.id, moved.id));
    expect(await letGoOfOldEvents(daysAgo(-30))).toBe(0);
    expect([await exists(upgraded.id), await exists(moved.id)]).toEqual([true, true]);
    expect(await db.select().from(outbox)).toHaveLength(0);
    sent.length = 0;
    await letGoOfOldEvents(daysAgo(-120));
    expect(to(await emailOf(moved))).toHaveLength(1);
    expect(to(await emailOf(upgraded))).toHaveLength(0);
  });

  it('gives a host whose pass was refunded the full notice too', async () => {
    const event = await past(200, { tier: 'free' });
    await cleanUp(today);
    expect(await exists(event.id)).toBe(true);
    expect(to(await emailOf(event))[0]!.text).toContain('we delete the event');
  });
});

describe('money on its way', () => {
  it('saves an event that is due to go', async () => {
    const event = await past(400);
    await letGoOfOldEvents(today);
    const db = await getDb();
    await db.insert(payments).values({ eventId: event.id, hostId: event.hostId, provider: 'stripe', tier: 'standard', amountCents: 3900, currency: 'eur', checkoutId: 'cs_late' });
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
    resetConfig();
    let status = 'unpaid';
    setStripeClient({
      checkout: { sessions: { retrieve: async () => ({ id: 'cs_late', status: 'complete', payment_status: status, payment_intent: 'pi_late', amount_total: 3900 }), expire: async () => Promise.reject(new Error('already complete')) } },
    } as unknown as Stripe);
    try {
      expect(await letGoOfOldEvents(daysAgo(-15))).toBe(0);
      expect(await exists(event.id)).toBe(true);
      status = 'paid';
      expect(await letGoOfOldEvents(daysAgo(-16))).toBe(0);
      expect((await readEvent(event.id)).tier).toBe('standard');
    } finally {
      setStripeClient(undefined);
      delete process.env.STRIPE_SECRET_KEY;
      delete process.env.STRIPE_WEBHOOK_SECRET;
    }
  });

  it('counts up to the last moment', async () => {
    const event = await past(17);
    const { mediaId } = await shoot(event);
    // What the clean-up read a minute ago is no longer true.
    expect(await deleteEvent(event, sql`${events.tier} = 'pro'`)).toBe(false);
    expect(await exists(event.id)).toBe(true);
    expect(await getStorage().head(await keysOf(mediaId))).not.toBeNull();
    expect(await deleteEvent(event)).toBe(true);
  });

  it('shows the day an event really goes', async () => {
    const event = await past(400);
    expect(dateOf(await deletedOn(event, today))).toBe(dateOf(daysAgo(-14)));
    await letGoOfOldEvents(today);
    const sentAt = (await (await getDb()).select().from(outbox).where(eq(outbox.eventId, event.id)))[0]!.sentAt!;
    expect(dateOf(await deletedOn(event, daysAgo(-5)))).toBe(dateOf(daysAgo(-14, sentAt)));
    expect(await deletedOn(await seedEvent({ revealAt: null }))).toEqual(new Date('2027-07-13T00:00:00Z'));
  });
});

describe('deleting an account', () => {
  it('takes events, photos and sign-ins with it, keeps the books, and says so', async () => {
    const host = await createHost();
    const [first, second] = [await seedEvent({ hostId: host.id }), await seedEvent({ hostId: host.id })];
    const other = await seedEvent();
    const { mediaId } = await shoot(first);
    const key = await keysOf(mediaId);
    const db = await getDb();
    await db.insert(sessions).values({ id: randomUUID(), userId: host.id, token: randomUUID(), expiresAt: daysAgo(-1) });
    const [order] = await db
      .insert(payments)
      .values({ eventId: first.id, hostId: host.id, eventTitle: 'Ours', buyerEmail: host.email, provider: 'test', tier: 'standard', amountCents: 3900, currency: 'eur', status: 'paid', paidAt: daysAgo(3), checkoutId: randomUUID() })
      .returning();
    await db.update(users).set({ locale: 'fr' }).where(eq(users.id, host.id));

    await deleteAccount(host.id);
    expect(await db.select().from(users).where(eq(users.id, host.id))).toEqual([]);
    expect(await db.select().from(sessions).where(eq(sessions.userId, host.id))).toEqual([]);
    expect([await exists(first.id), await exists(second.id), await exists(other.id)]).toEqual([false, false, true]);
    expect(await getStorage().head(key)).toBeNull();
    expect((await db.select().from(payments).where(eq(payments.id, order!.id)))[0]).toMatchObject({ hostId: null, eventId: null, buyerEmail: host.email, status: 'paid', usedAt: expect.any(Date) });
    expect(to(host.email).map((email) => email.subject)).toEqual(['Votre compte VowCam est supprimé']);
    await deleteAccount(host.id);
    expect(to(host.email)).toHaveLength(1);

    // They write to us afterwards: that counts as well, and a photo had arrived.
    expect(await withdraw(order!.id, host.id, { name: 'Nora', email: host.email })).toBe(false);
    expect(await withdrawWithoutAccount(order!.id, { name: 'Nora', email: host.email })).toBe(true);
    expect((await db.select().from(payments).where(eq(payments.id, order!.id)))[0]).toMatchObject({ withdrawnName: 'Nora', refundDue: false, withdrawalSentAt: expect.any(Date) });
  });
});

describe('reporting a photo', () => {
  const ask = (event: EventRow, mediaId: string, token: string | null, body: object) =>
    report(
      new Request(`http://localhost:3000/api/e/${event.slug}/media/${mediaId}/report`, {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      }),
      { params: Promise.resolve({ slug: event.slug, mediaId }) },
    );
  const isShown = async (event: EventRow, mediaId: string, token: string) => {
    const response = await gallery(new Request(`http://localhost:3000/api/e/${event.slug}/media`, { headers: { Authorization: `Bearer ${token}` } }), { params: Promise.resolve({ slug: event.slug }) });
    return ((await response.json()) as { items: { id: string }[] }).items.some((item) => item.id === mediaId);
  };
  const open = (overrides: Partial<NewEventRow> = {}) => seedEvent({ revealAt: null, title: 'Nora & <Sami>', ...overrides });

  it('tells the hosts, who decide, and answers whoever left an address', async () => {
    const event = await open();
    const { mediaId, token } = await shoot(event);
    expect((await ask(event, mediaId, token, { reason: 'me', message: 'Please <b>no</b>', email: 'guest@example.com', locale: 'es' })).status).toBe(200);
    // Theirs to decide, so it stays until they do.
    expect(await isShown(event, mediaId, token)).toBe(true);
    const [mail] = to(await emailOf(event));
    for (const part of ['they are in it', 'Please <b>no</b>', 'filter=reported', 'can still see it']) expect(mail!.text).toContain(part);
    expect(mail!.text).not.toContain('guest@example.com');
    expect(mail!.html).not.toContain('<b>no');
    expect(to('owner@example.org')).toEqual([]);

    expect((await getEventStats(event.id)).reported).toBe(1);
    const page = await listForHost(event.id, { filter: 'reported', kind: null, guestId: null, cursor: null });
    expect(page.items.map((item) => [item.id, item.reports])).toEqual([[mediaId, [{ reason: 'me', message: 'Please <b>no</b>' }]]]);
    expect(JSON.stringify(page)).not.toContain('guest@example.com');

    await flagMedia(event.id, [mediaId], { isHidden: true });
    expect(await isShown(event, mediaId, token)).toBe(false);
    expect((await openHostGallery(event.id, { filter: 'all', kind: null, guestId: null })).counts.reported).toBe(0);
    const answers = to('guest@example.com');
    expect(answers.map((email) => email.subject)).toEqual([expect.stringMatching(/^Hemos recibido tu denuncia R-/), expect.stringMatching(/^Resultado de tu denuncia R-/)]);
    expect(answers[1]!.text).toContain('se ha retirado');
  });

  it('hides what is said to be illegal at once, tells us too, and brings it back when it is fine', async () => {
    const event = await open();
    const { mediaId, token } = await shoot(event);
    await ask(event, mediaId, token, { reason: 'illegal', email: 'guest@example.com', locale: 'xx' });
    expect(await isShown(event, mediaId, token)).toBe(false);
    const [row] = await (await getDb()).select().from(reports).where(eq(reports.mediaItemId, mediaId));
    expect(row).toMatchObject({ hidIt: true, locale: 'en', resolvedAt: null });
    expect(to('owner@example.org')[0]).toMatchObject({ subject: `Report of illegal content, please act: ${reportNumber(row!.id)}`, text: expect.stringContaining(`npm run report -- remove ${reportNumber(row!.id)}`) });

    await keepReported(event.id, [mediaId]);
    expect(await isShown(event, mediaId, token)).toBe(true);
    expect(to('guest@example.com').at(-1)!.text).toContain('stays in the album');
    // Looked at once: another report counts, but does not take it away again.
    await ask(event, mediaId, token, { reason: 'illegal' });
    expect(await isShown(event, mediaId, token)).toBe(true);
    expect((await getEventStats(event.id)).reported).toBe(1);
  });

  it('does not bring back what the hosts had hidden themselves', async () => {
    const event = await open();
    const { mediaId, token } = await shoot(event);
    await ask(event, mediaId, token, { reason: 'other' });
    await (await getDb()).update(mediaItems).set({ isHidden: true }).where(eq(mediaItems.id, mediaId));
    await keepReported(event.id, [mediaId]);
    expect(await isShown(event, mediaId, token)).toBe(false);
  });

  it('lets one phone hide only a few', async () => {
    const event = await open();
    const { body } = await joinAs(event);
    const ids: string[] = [];
    for (let shot = 0; shot < 4; shot++) ids.push((await phone(event, body.token).shoot()).mediaId!);
    for (const id of ids) await ask(event, id, body.token, { reason: 'illegal' });
    expect(await Promise.all(ids.map((id) => isShown(event, id, body.token)))).toEqual([false, false, false, true]);
  });

  it('hides no more by joining again, and says so once an hour instead of each time', async () => {
    const event = await open();
    const { body } = await joinAs(event);
    const ids: string[] = [];
    for (let shot = 0; shot < 13; shot++) ids.push((await phone(event, body.token).shoot()).mediaId!);
    // Phones that have sent nothing are all the same somebody.
    for (const id of ids) expect((await ask(event, id, (await joinAs(event)).body.token, { reason: 'illegal' })).status).toBe(200);
    expect((await Promise.all(ids.map((id) => isShown(event, id, body.token)))).filter((shown) => !shown)).toHaveLength(3);
    const subjects = to(await emailOf(event)).map((email) => email.subject);
    expect(subjects.filter((subject) => subject.startsWith('Somebody reported'))).toHaveLength(10);
    expect(subjects.filter((subject) => subject.startsWith('More photos'))).toHaveLength(1);
    expect(to('owner@example.org').at(-1)!.subject).toContain('More reports');
  });

  it('cannot be used to write to strangers', async () => {
    const event = await open({ title: 'Win at evil.example' });
    const { body } = await joinAs(event);
    const ids: string[] = [];
    for (let shot = 0; shot < 5; shot++) ids.push((await phone(event, body.token).shoot()).mediaId!);
    for (const id of ids) await ask(event, id, body.token, { reason: 'other', email: shoutOrNot(ids.indexOf(id)) });
    expect(sent.filter((email) => email.to.toLowerCase() === 'stranger@example.com')).toHaveLength(3);
    await flagMedia(event.id, ids, { isHidden: true });
    const all = sent.filter((email) => email.to.toLowerCase() === 'stranger@example.com');
    expect(all).toHaveLength(6);
    for (const { subject, text } of all) expect(subject + text).not.toContain('evil');
  });

  it('is only for people who can see the photo', async () => {
    const event = await open();
    const { mediaId, token } = await shoot(event);
    const [locked, elsewhere] = [await open({ revealAt: daysAgo(-1) }), await open()];
    const inLocked = await shoot(locked);
    expect((await ask(event, mediaId, null, { reason: 'other' })).status).toBe(403);
    expect((await ask(locked, inLocked.mediaId, inLocked.token, { reason: 'other' })).status).toBe(423);
    expect((await ask(elsewhere, mediaId, (await joinAs(elsewhere)).body.token, { reason: 'other' })).status).toBe(404);
    for (const body of [{}, { reason: 'boring' }, { reason: 'me', email: 'nobody' }, { reason: 'me', message: 'x'.repeat(1001) }]) expect((await ask(event, mediaId, token, body)).status).toBe(400);
    expect((await ask(event, 'not-an-id', token, { reason: 'me' })).status).toBe(400);
    expect(await (await getDb()).select().from(reports).where(eq(reports.eventId, event.id))).toEqual([]);
  });

  it('is answered as removed when the photo or the whole event goes', async () => {
    const event = await open();
    const [one, two] = [await shoot(event), await shoot(event)];
    await ask(event, one.mediaId, one.token, { reason: 'me', email: 'one@example.com' });
    await ask(event, two.mediaId, two.token, { reason: 'me', email: 'two@example.com' });
    await deleteMedia(event.id, [one.mediaId]);
    await deleteEvent(await readEvent(event.id));
    for (const address of ['one@example.com', 'two@example.com']) expect(to(address).at(-1)!.text).toContain('taken out of the album');
    const kept = await (await getDb()).select().from(reports).where(eq(reports.email, 'two@example.com'));
    expect(kept[0]).toMatchObject({ eventId: null, mediaItemId: null, outcome: 'removed', eventTitle: 'Nora & <Sami>' });
    await cleanUp(daysAgo(-366));
    expect(await (await getDb()).select().from(reports).where(eq(reports.email, 'two@example.com'))).toEqual([]);
  });
});

const shoutOrNot = (index: number) => (index % 2 ? 'Stranger@Example.com' : 'stranger@example.com');

describe('what hosts hear by email', () => {
  it('starts with the link, the code and the signs, in their language', async () => {
    const event = await seedEvent({ title: 'Zoé & Sami', revealAt: new Date('2027-06-13T08:00:00Z'), timezone: 'Europe/Paris' });
    await tellCreated(event);
    await tellCreated(event);
    const mail = to(await emailOf(event));
    expect(mail).toHaveLength(1);
    for (const part of [`https://app.example.org/e/${event.slug}?k=${event.joinCode}`, event.joinCode, `/dashboard/events/${event.id}/qr`, 'June 13 at 10:00', '10 guests and 25 photos']) expect(mail[0]!.text).toContain(part);

    const french = await seedEvent({ revealAt: null });
    await (await getDb()).update(users).set({ locale: 'fr' }).where(eq(users.id, french.hostId));
    await tellCreated(french);
    expect(to(await emailOf(french))[0]!.text.replaceAll('\u00a0', ' ')).toContain('Vous avez la formule Intime : 10 invités et 25 photos');
  });

  it('says once that the event is full, and again after a bigger pass fills up too', async () => {
    const event = await seedEvent({ mediaCount: 25 });
    const { body } = await joinAs(event);
    for (let shot = 0; shot < 3; shot++) expect((await phone(event, body.token).reserve()).body.error).toBe('roll_full');
    const address = await emailOf(event);
    expect(to(address)).toHaveLength(1);
    for (const part of ['25 photos', 'Nothing is lost', `/dashboard/events/${event.id}/pass`]) expect(to(address)[0]!.text).toContain(part);
    await (await getDb()).update(events).set({ tier: 'pro', storageBytes: 150 * 1024 ** 3 }).where(eq(events.id, event.id));
    expect((await phone(event, body.token).reserve()).body.error).toBe('storage_full');
    expect(to(address)).toHaveLength(2);
    // There is no bigger pass to offer.
    expect(to(address)[1]!.text).not.toContain('/pass');
  });

  it('says that guests are turned away at the door', async () => {
    const event = await seedEvent({ guestCount: 10 });
    for (let guest = 0; guest < 2; guest++) expect((await joinAs(event)).body.error).toBe('event_full');
    const mail = to(await emailOf(event));
    expect(mail).toHaveLength(1);
    expect(mail[0]!.text).toContain('10 guests');
  });

  it('says once that the film is ready, whoever looks first', async () => {
    const event = await seedEvent({ revealAt: daysAgo(-1), requireModeration: true });
    await shoot(event);
    await tellDeveloped(await readEvent(event.id));
    await tellHosts(today);
    expect(sent).toEqual([]);
    const later = daysAgo(-1.01);
    const seen = await readEvent(event.id);
    await Promise.all([tellDeveloped(seen, later), tellDeveloped(seen, later), tellHosts(later)]);
    const mail = to(await emailOf(event));
    expect(mail).toHaveLength(1);
    for (const part of ['sent 1 file', '1 of them waits for you to approve', '/gallery', 'online until']) expect(mail[0]!.text).toContain(part);
  });

  it('does not tell hosts what they did themselves, or about an empty film', async () => {
    const [early, empty] = [await seedEvent({ revealAt: daysAgo(-1) }), await seedEvent({ revealAt: daysAgo(1) })];
    await shoot(early);
    await revealNow(early.id);
    await tellHosts(daysAgo(-2));
    await tellDeveloped(await readEvent(empty.id));
    expect(sent).toEqual([]);
  });

  it('tells them again when they choose a new time to develop', async () => {
    const event = await seedEvent({ revealAt: daysAgo(0.1) });
    await shoot(event);
    await tellHosts(new Date());
    expect(sent).toHaveLength(1);
    const form = (revealLocal: string) => {
      const data = new FormData();
      for (const [name, value] of Object.entries({ ...eventFormValues(event), revealLocal, reveal: 'delayed' })) if (value !== false) data.set(name, String(value ?? ''));
      return parseEventForm(data);
    };
    const parsed = form(dateOf(daysAgo(-3)) + 'T10:00');
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.state));
    await updateEvent(await readEvent(event.id), parsed.input);
    expect((await readEvent(event.id)).readyToldAt).toBeNull();
    await tellHosts(daysAgo(-4));
    expect(sent).toHaveLength(2);
  });

  it('sends later what a mail server did not take, forgets what it said, and lets old news go', async () => {
    const event = await seedEvent();
    mailFails = true;
    await tellCreated(event);
    expect(sent).toEqual([]);
    mailFails = false;
    await tellHosts(new Date());
    await tellHosts(new Date());
    expect(sent).toHaveLength(1);
    expect((await (await getDb()).select().from(outbox))[0]).toMatchObject({ message: null, sentAt: expect.any(Date) });

    mailFails = true;
    await tellCreated(await seedEvent());
    mailFails = false;
    await tellHosts(daysAgo(-8));
    expect(sent).toHaveLength(1);
  });
});

it.each<[Partial<EventRow> & { tier: Tier }, string]>([
  [{ tier: 'free', guestCount: 7, mediaCount: 19 }, ''],
  [{ tier: 'free', guestCount: 8, mediaCount: 24 }, 'photos 24/25, guests 8/10'],
  [{ tier: 'free', guestCount: 10, mediaCount: 5 }, 'guests 10/10 full'],
  [{ tier: 'standard', guestCount: 150, mediaCount: 90_000 }, 'guests 150/150 full'],
  [{ tier: 'pro', guestCount: 900, mediaCount: 90_000, storageBytes: 149 * 1024 ** 3 }, `storage ${149 * 1024 ** 3}/${150 * 1024 ** 3} full`],
])('limits worth telling a host about: %j', (event, expected) => {
  const limits = limitsNear({ guestCount: 0, mediaCount: 0, storageBytes: 0, ...event });
  expect(limits.map(({ kind, used, max, isFull }) => `${kind} ${used}/${max}${isFull ? ' full' : ''}`).join(', ')).toBe(expected);
});
