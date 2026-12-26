import 'server-only';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { chooseLocale, type LocaleChoice } from '@/i18n/locales';
import type { GuestStateView } from '@/lib/guest-view';
import { getHost } from '@/server/auth/session';
import type { EventRow } from '@/server/db/schema';
import { getEventBySlug } from '@/server/events/queries';
import { findGuest, guestCookieName, tryKey } from './access';
import { toGuestState } from './view';

interface GuestPage extends LocaleChoice {
  event: EventRow;
  /** null when the visitor still has to enter the code. */
  state: GuestStateView | null;
}

/** Looks up the event behind a guest page and checks the visitor may see it: a known phone, the code, or the host. */
export async function openGuestPage({ params, searchParams }: Pick<PageProps<'/e/[slug]'>, 'params' | 'searchParams'>): Promise<GuestPage> {
  await connection();
  const [{ slug }, { k }, cookieStore, headerStore] = await Promise.all([params, searchParams, cookies(), headers()]);
  const event = await getEventBySlug(slug);
  if (!event) notFound();

  const language = chooseLocale(headerStore.get('accept-language'), cookieStore.get('guest_locale')?.value);
  const guest = await findGuest(event.id, cookieStore.get(guestCookieName(event.id))?.value);
  const isIn = guest !== null && !guest.isBlocked;
  const allowed = isIn || (await tryKey(event, k, headerStore)).opens || (await getHost())?.id === event.hostId;
  return { ...language, event, state: allowed ? await toGuestState(event, guest) : null };
}
