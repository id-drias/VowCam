import { en, type BuyerStrings } from './en';
import { fr } from './fr';
import type { BuyerLocale } from './locale';

export * from './locale';
export type { BuyerStrings };

const STRINGS: Record<BuyerLocale, BuyerStrings> = { en, fr };

export const buyerStrings = (locale: BuyerLocale): BuyerStrings => STRINGS[locale];
