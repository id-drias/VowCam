import { BRAND } from './brand';

/** A paragraph, or a list. `{support}` stands for the support address. */
export type TermsBlock = string | readonly string[];

export interface TermsSection {
  heading: string;
  body: readonly TermsBlock[];
}

/** Who sells, in one line per fact. The law wants all of them before anyone orders. */
export const sellerLines = (): string[] =>
  [BRAND.legalName, BRAND.legalAddress, BRAND.registration, BRAND.supportEmail, BRAND.supportPhone].filter((line): line is string => Boolean(line));
