import { preferredTags } from '../locales';

/** The languages people can buy in: order pages, terms and emails. The rest of the hosts' area is English. */
export const BUYER_LOCALES = ['en', 'fr'] as const;
export type BuyerLocale = (typeof BUYER_LOCALES)[number];

export const BUYER_COOKIE = 'buyer_locale';

export const isBuyerLocale = (value: unknown): value is BuyerLocale => (BUYER_LOCALES as readonly unknown[]).includes(value);

/** What they picked, or else the first language in their browser's list that we sell in. */
export function buyerLocaleFrom(headers: Headers): BuyerLocale {
  const picked = headers.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${BUYER_COOKIE}=(\\w+)`))?.[1];
  if (isBuyerLocale(picked)) return picked;
  return preferredTags(headers.get('accept-language')).map((tag) => tag.toLowerCase().split('-')[0]).find(isBuyerLocale) ?? 'en';
}
