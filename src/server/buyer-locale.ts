import 'server-only';
import { headers } from 'next/headers';
import { buyerLocaleFrom, type BuyerLocale } from '@/i18n/buyer/locale';

/** The language this visitor buys in. */
export const getBuyerLocale = async (): Promise<BuyerLocale> => buyerLocaleFrom(await headers());
