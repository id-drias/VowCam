import 'server-only';
import { cookies, headers } from 'next/headers';
import { BUYER_COOKIE, buyerLocaleFrom, isBuyerLocale, type BuyerLocale } from '@/i18n/buyer/locale';

/**
 * The language this visitor buys in. The cookie is read as a cookie and not from the headers: when somebody has just
 * picked a language, the page is drawn again in the same request, and only the cookie store knows about it by then.
 */
export async function getBuyerLocale(): Promise<BuyerLocale> {
  const picked = (await cookies()).get(BUYER_COOKIE)?.value;
  return isBuyerLocale(picked) ? picked : buyerLocaleFrom(await headers());
}
