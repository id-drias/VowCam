import 'server-only';
import type { EventFormValues } from '@/components/host/event-form/event-form';
import { isBuyerLocale, type BuyerLocale } from '@/i18n/buyer/locale';
import type { Tier } from '@/lib/plans';
import { linkFor } from '@/lib/slug';
import { addDays } from '@/lib/time';
import { NEW_EVENT_VALUES } from './form-values';

type Query = Record<string, string | string[] | undefined>;
export type PaidTier = Exclude<Tier, 'free'>;

export interface HandOff {
  /** The form as it opens, with what the couple already chose. */
  values: EventFormValues;
  pass: PaidTier | null;
  /** The language they read the website in, if we sell in it. */
  locale: BuyerLocale | null;
  /** This page again, for after signing in. */
  path: string;
}

export const paidTier = (value: unknown): PaidTier | null => (value === 'standard' || value === 'pro' ? value : null);

/**
 * What people filled in on the website before they had an account:
 * /dashboard/new?title=Nora+%26+Sami&date=2027-06-12&mode=hybrid&pass=pro&lang=fr.
 * Anyone can write such a link, so it only ever fills in a form. Whatever does
 * not fit is left out.
 */
export function readHandOff(query: Query): HandOff {
  const text = (name: string) => (typeof query[name] === 'string' ? query[name].trim() : '');
  const title = text('title').slice(0, 80);
  const date = isDate(text('date')) ? text('date') : '';
  const mode = text('mode') === 'hybrid' ? 'hybrid' : text('mode') === 'disposable' ? 'disposable' : null;
  const pass = paidTier(text('pass'));
  const lang = text('lang');
  const locale = isBuyerLocale(lang) ? lang : null;

  const kept = new URLSearchParams(Object.entries({ title, date, mode, pass, lang: locale }).filter((entry): entry is [string, string] => Boolean(entry[1])));
  return {
    values: {
      ...NEW_EVENT_VALUES,
      title,
      slug: linkFor(title),
      eventDate: date,
      revealLocal: date && `${addDays(date, 1)}T10:00`,
      ...(mode && { mode }),
      // An open album is there to be seen at once, as the form does when somebody picks it.
      ...(mode === 'hybrid' && { reveal: 'instant' as const }),
    },
    pass,
    locale,
    // Sign-in turns away return addresses with a bare asterisk in them.
    path: `/dashboard/new${kept.size > 0 ? `?${kept.toString().replaceAll('*', '%2A')}` : ''}`,
  };
}

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}
