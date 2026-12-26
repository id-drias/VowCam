import { BRAND } from '@/lib/brand';
import { TERMS_VERSION } from '@/lib/orders';
import type { TermsSection } from '@/lib/terms';
import { buyerStrings, type BuyerLocale } from './index';
import { termsEn } from './terms-en';
import { termsFr } from './terms-fr';

/**
 * The terms as plain text, because buyers get them in two places: on the page, and in the email that confirms their
 * order, which has to hold all of them and not just a link. After a change, give TERMS_VERSION in lib/orders.ts the new date.
 */
export const termsSections = (locale: BuyerLocale): TermsSection[] => (locale === 'fr' ? termsFr() : termsEn());

/** The same terms for an email. */
export function termsAsText(locale: BuyerLocale): string {
  const text = termsSections(locale)
    .map(({ heading, body }) => [heading.toUpperCase(), ...body.map((block) => (typeof block === 'string' ? block : block.map((line) => `- ${line}`).join('\n')))].join('\n\n'))
    .join('\n\n\n')
    .replaceAll('{support}', BRAND.supportEmail);
  return `${buyerStrings(locale).termsPage.emailTitle(TERMS_VERSION).toUpperCase()}\n\n${text}`;
}
