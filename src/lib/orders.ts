import type { BuyerLocale } from '@/i18n/buyer/locale';

/** Rules about orders that the pages, the emails and the server share. */

/** Changes whenever the terms do, in any language, or the two sentences a buyer ticks. Every order keeps the version it was made under. */
export const TERMS_VERSION = '2026-12-26';

/** The two boxes a buyer ticks before paying. Their wording is in i18n/buyer. */
export type Consent = 'terms' | 'start';

export const WITHDRAWAL_DAYS = 14;
const DAY_MS = 24 * 60 * 60_000;

/** Short enough to read out on the phone. */
export const orderNumber = (paymentId: string): string => `VC-${paymentId.replaceAll('-', '').slice(0, 8).toUpperCase()}`;

/** Orders are dated where the business is, not in UTC: at half past midnight in Paris it is a new day. */
const ZONE = 'Europe/Paris';

/** The last day to withdraw, as midnight UTC. The day of the order does not count, and a period cannot end on a weekend. */
export function lastWithdrawalDay(paidAt: Date): Date {
  const orderedOn = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(paidAt);
  const day = new Date(new Date(`${orderedOn}T00:00:00Z`).getTime() + WITHDRAWAL_DAYS * DAY_MS);
  const weekday = day.getUTCDay();
  return new Date(day.getTime() + (weekday === 6 ? 2 : weekday === 0 ? 1 : 0) * DAY_MS);
}

/**
 * Open for a few days more than we say. A period that ends on a public holiday runs on to the next working day, and which
 * days those are depends on where the buyer lives.
 */
const EXTRA_DAYS = 5;
export const isWithinWithdrawal = (paidAt: Date, now: Date): boolean => now.getTime() < lastWithdrawalDay(paidAt).getTime() + (1 + EXTRA_DAYS) * DAY_MS;

const TAGS: Record<BuyerLocale, string> = { en: 'en-GB', fr: 'fr-FR' };

export function formatDay(date: Date, locale: BuyerLocale = 'en', timeZone = ZONE): string {
  const day = new Intl.DateTimeFormat(TAGS[locale], { day: 'numeric', month: 'long', year: 'numeric', timeZone }).format(date);
  return locale === 'fr' ? day.replace(/^1 /, '1er ') : day;
}

/** With the zone, for records that may have to prove something. */
export function formatMoment(date: Date, locale: BuyerLocale = 'en'): string {
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(date);
  return locale === 'fr' ? `${formatDay(date, 'fr')} à ${time} (heure de Paris)` : `${formatDay(date)}, ${time} Paris time`;
}
