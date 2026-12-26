'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { z } from 'zod';
import { isBuyerLocale, type BuyerLocale } from '@/i18n/buyer/locale';
import { TERMS_VERSION, type Consent } from '@/lib/orders';
import { isUpgrade, type Tier } from '@/lib/plans';
import { getAppUrl } from '@/server/app-url';
import { getAuth } from '@/server/auth';
import { rememberLocale, saveHostLocale } from '@/server/auth/locale';
import { requireHost } from '@/server/auth/session';
import { getBuyerLocale } from '@/server/buyer-locale';
import type { EventRow } from '@/server/db/schema';
import { paymentMode, settlePayment, startCheckout } from '@/server/payments';
import { hasOpenWithdrawal, withdraw } from '@/server/payments/orders';
import { rateLimit } from '@/server/rate-limit';
import { paidTier } from './hand-off';
import { parseEventForm, type EventFormState } from './input';
import { tellCreated } from './notices';
import { allowClips, changeGuestCode, createEvent, deleteEvent, revealNow, setEventActive, updateEvent } from './mutations';
import { getHostEvent } from './queries';

/** Every action starts here: signed in, and the event is theirs. */
async function ownEvent(eventId: string): Promise<EventRow> {
  const host = await requireHost();
  const event = await getHostEvent(eventId, host.id);
  if (!event) redirect('/dashboard');
  return event;
}

/** Clears every host page the browser has kept, so lists and totals are never stale. */
const refreshHostPages = () => revalidatePath('/dashboard', 'layout');

export async function createEventAction(_previous: EventFormState, formData: FormData): Promise<EventFormState> {
  const host = await requireHost();
  const { allowed } = await rateLimit(`create-event:${host.id}`, 20, 60 * 60);
  if (!allowed) return { errors: {}, message: 'You have made a lot of events this hour. Try again later.' };

  const parsed = parseEventForm(formData);
  if (!parsed.ok) return parsed.state;
  const result = await createEvent(host.id, parsed.input);
  if (!result.ok) return fieldError(result.field, result.message);
  refreshHostPages();
  // The language they read the website in, for the pages where they pay.
  const locale = formData.get('lang');
  if (isBuyerLocale(locale)) await rememberLocale(locale);
  else await saveHostLocale(host.id, await getBuyerLocale());
  after(() => tellCreated(result.event));
  const pass = paymentMode() === 'unavailable' ? null : paidTier(formData.get('pass'));
  redirect(`/dashboard/events/${result.event.id}${pass ? `/pass?pick=${pass}` : '?new=1'}`);
}

export async function updateEventAction(
  eventId: string,
  _previous: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const event = await ownEvent(eventId);
  const parsed = parseEventForm(formData);
  if (!parsed.ok) return parsed.state;
  const result = await updateEvent(event, parsed.input);
  if (!result.ok) return fieldError(result.field, result.message);
  refreshHostPages();
  return { errors: {}, message: 'Changes saved', submittedAt: Date.now() };
}

export async function setEventActiveAction(eventId: string, isActive: boolean): Promise<void> {
  const event = await ownEvent(eventId);
  await setEventActive(event.id, isActive);
  refreshHostPages();
}

export async function changeGuestCodeAction(eventId: string): Promise<void> {
  await changeGuestCode(await ownEvent(eventId));
  refreshHostPages();
}

export async function allowClipsAction(eventId: string): Promise<void> {
  await allowClips((await ownEvent(eventId)).id);
  refreshHostPages();
}

export async function revealNowAction(eventId: string): Promise<void> {
  const event = await ownEvent(eventId);
  await revealNow(event.id);
  refreshHostPages();
}

export async function deleteEventAction(eventId: string, formData: FormData): Promise<void> {
  const event = await ownEvent(eventId);
  // The form asks for the name, and the server checks it: this cannot be undone.
  if (String(formData.get('confirmTitle') ?? '').trim() !== event.title) return;
  await deleteEvent(event);
  refreshHostPages();
  redirect('/dashboard?deleted=1');
}

/** Only from the order page: it carries what the buyer ticked, and which terms they had in front of them, in which language. */
export async function startCheckoutAction(eventId: string, tier: Tier, termsVersion: string, locale: BuyerLocale, formData: FormData): Promise<void> {
  const host = await requireHost();
  const event = await getHostEvent(eventId, host.id);
  if (!event) redirect('/dashboard');
  const orderPage = `/dashboard/events/${event.id}/pass/order?pick=${tier}`;
  if (termsVersion !== TERMS_VERSION) redirect(`${orderPage}&problem=changed`);
  if (!(['terms', 'start'] satisfies Consent[]).every((name) => formData.get(name) === 'on')) redirect(`${orderPage}&problem=tick`);
  if (isBuyerLocale(locale)) await saveHostLocale(host.id, locale);
  // The pass may have changed in another tab.
  if (!isUpgrade(event.tier, tier) || (await hasOpenWithdrawal(event.id))) redirect(`/dashboard/events/${event.id}/pass`);
  redirect(await startCheckout(event, host, tier, await getAppUrl(), { termsVersion, locale: isBuyerLocale(locale) ? locale : 'en', at: new Date() }));
}

const withdrawalSchema = z.object({ name: z.string().trim().min(2).max(120), email: z.email().max(200) });

export async function withdrawAction(orderId: string, formData: FormData): Promise<void> {
  const host = await requireHost('/dashboard/orders');
  const statement = withdrawalSchema.safeParse(Object.fromEntries(formData));
  if (!statement.success) redirect(`/dashboard/orders/${orderId}/withdraw?problem=details`);
  const done = await withdraw(orderId, host.id, statement.data);
  refreshHostPages();
  redirect(`/dashboard/orders${done ? `?withdrawn=${orderId}` : ''}`);
}

/** Development only: stands in for the card form when Stripe has no keys. */
export async function payTestCheckoutAction(eventId: string, checkoutId: string): Promise<void> {
  const event = await ownEvent(eventId);
  if (paymentMode() !== 'test' || !checkoutId.startsWith('test_')) redirect(`/dashboard/events/${event.id}/pass`);
  await settlePayment(checkoutId, `test_payment_${Date.now()}`);
  refreshHostPages();
  redirect(`/dashboard/events/${event.id}/pass?checkout=${checkoutId}`);
}

export async function signOutAction(): Promise<void> {
  const auth = await getAuth();
  await auth.api.signOut({ headers: await headers() });
  redirect('/');
}

function fieldError(field: string, message: string): EventFormState {
  return { errors: { [field]: message }, message: 'Check the highlighted fields.', submittedAt: Date.now() };
}
