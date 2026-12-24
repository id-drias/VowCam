/** What the print studio offers. Shared by the form and the server that draws the files. */
export const SIGN_STYLES = [
  {
    id: 'tent',
    name: 'Table tent',
    description: 'One sheet, folded in half. Reads from both sides.',
    tip: 'Print on card, 160 g or heavier, and fold it along the dashes so the two halves lean on each other.',
  },
  {
    id: 'film',
    name: 'Film strip cards',
    description: 'Four postcards on a sheet, one for each table.',
    tip: 'Print on card or photo paper and cut along the dashes. One sheet covers four tables.',
  },
  {
    id: 'acrylic',
    name: 'Acrylic sign',
    description: 'One big page for a stand, an easel or the bar.',
    tip: 'Fits a standard acrylic stand. For a poster, send the PDF to a print shop: it stays sharp at any size.',
  },
] as const;

export type SignStyle = (typeof SIGN_STYLES)[number]['id'];

export const PAPERS = {
  a4: { name: 'A4', width: 210, height: 297 },
  letter: { name: 'US Letter', width: 215.9, height: 279.4 },
} as const;
export type Paper = keyof typeof PAPERS;

export const MAX_SIGN_STEPS = 4;
export const SIGN_TEXT_LIMITS = { title: 80, message: 160, steps: 400, codeLabel: 20 } as const;

/** The words a host can change. */
export interface SignText {
  title: string;
  message: string;
  steps: string;
  codeLabel: string;
}

/** Places where people put Letter in the printer rather than A4. */
export function usualPaper(acceptLanguage: string | null): Paper {
  return /-(US|CA|MX|CO|CL|VE|PH)\b/i.test((acceptLanguage ?? '').split(',')[0] ?? '') ? 'letter' : 'a4';
}
