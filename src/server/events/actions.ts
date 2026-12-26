'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Tier } from '@/lib/plans';
import { getAppUrl } from '@/server/app-url';
import { getAuth } from '@/server/auth';
import { requireHost } from '@/server/auth/session';
import type { EventRow } from '@/server/db/schema';
import { paymentMode, settlePayment, startCheckout } from '@/server/payments';
import { rateLimit } from '@/server/rate-limit';
import { paidTier } from './hand-off';
import { parseEventForm, type EventFormState } from './input';
import { createEvent, deleteEvent, revealNow, setEventActive, updateEvent } from './mutations';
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

export async function startCheckoutAction(eventId: string, tier: Tier): Promise<void> {
  const host = await requireHost();
  const event = await getHostEvent(eventId, host.id);
  if (!event) redirect('/dashboard');
  redirect(await startCheckout(event, host, tier, await getAppUrl()));
}

/** Development only: stands in for the card form when Stripe has no keys. */
export async function payTestCheckoutAction(eventId: string, checkoutId: string): Promise<void> {
  const event = await ownEvent(eventId);
  if (paymentMode() !== 'test' || !checkoutId.startsWith('test_')) redirect(`/dashboard/events/${event.id}/pass`);
  const result = await settlePayment(checkoutId, `test_payment_${Date.now()}`);
  refreshHostPages();
  redirect(`/dashboard/events/${event.id}/pass${result?.payment.status === 'paid' ? '?paid=1' : ''}`);
}

export async function signOutAction(): Promise<void> {
  const auth = await getAuth();
  await auth.api.signOut({ headers: await headers() });
  redirect('/');
}

function fieldError(field: string, message: string): EventFormState {
  return { errors: { [field]: message }, message: 'Check the highlighted fields.', submittedAt: Date.now() };
}
