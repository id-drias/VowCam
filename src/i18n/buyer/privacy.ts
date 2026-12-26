import type { TermsSection } from '@/lib/terms';
import type { BuyerLocale } from './locale';
import { privacyEn } from './privacy-en';
import { privacyFr } from './privacy-fr';

export const PRIVACY_UPDATED = '2026-12-26';

export const privacySections = (locale: BuyerLocale): TermsSection[] => (locale === 'fr' ? privacyFr() : privacyEn());
