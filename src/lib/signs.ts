/** The words a host can change. Each design prints some of them. */
export interface SignText {
  title: string;
  date: string;
  /** The few words on a square card, which has no room for the instructions. */
  invite: string;
  message: string;
  steps: string;
  codeLabel: string;
}

interface SignStyleInfo {
  id: string;
  name: string;
  description: string;
  tip: string;
  /** What is printed besides the heading, the code and the link. */
  words: readonly ('date' | 'invite' | 'message' | 'steps')[];
  /** The two ways to print it, if there is a choice. */
  backgrounds?: { color: string; white: string };
}

const STATIONERY_INKS = { color: 'Slate and gold', white: 'One ink, any printer' };

/** What the print studio offers. Shared by the form and the server that draws the files. The first three are the website's. */
export const SIGN_STYLES = [
  {
    id: 'table',
    name: 'Table card',
    description: '12 cm square, two to a page. One for every six or eight guests is plenty.',
    tip: 'Print at full size (100%) on matt card, 200 g or heavier, and cut along the corner marks.',
    words: ['date', 'invite'],
    backgrounds: STATIONERY_INKS,
  },
  {
    id: 'place',
    name: 'Place card',
    description: '8 cm square, six to a page. For each plate, the bar and the photo corner.',
    tip: 'Print at full size (100%) on matt card, 200 g or heavier, and cut along the corner marks.',
    words: ['date', 'invite'],
    backgrounds: STATIONERY_INKS,
  },
  {
    id: 'welcome',
    name: 'Welcome sign',
    description: 'A full page for a frame or an easel by the entrance.',
    tip: 'For a bigger one, send the PDF to a print shop: it stays sharp at any size.',
    words: ['date', 'message', 'steps'],
    backgrounds: STATIONERY_INKS,
  },
  {
    id: 'tent',
    name: 'Table tent',
    description: 'One sheet, folded in half. Reads from both sides.',
    tip: 'Print on card, 160 g or heavier, and fold it along the dashes so the two halves lean on each other.',
    words: ['message', 'steps'],
  },
  {
    id: 'film',
    name: 'Film strip cards',
    description: 'Four postcards on a sheet, one for each table.',
    tip: 'Print on card or photo paper and cut along the dashes. One sheet covers four tables.',
    words: ['message', 'steps'],
  },
  {
    id: 'acrylic',
    name: 'Acrylic sign',
    description: 'One big page for a stand, an easel or the bar.',
    tip: 'Fits a standard acrylic stand. For a poster, send the PDF to a print shop: it stays sharp at any size.',
    words: ['message', 'steps'],
    backgrounds: { color: 'Your camera colour', white: 'White, or clear film' },
  },
] as const satisfies readonly SignStyleInfo[];

export type SignStyle = (typeof SIGN_STYLES)[number]['id'];

export const PAPERS = {
  a4: { name: 'A4', width: 210, height: 297 },
  letter: { name: 'US Letter', width: 215.9, height: 279.4 },
} as const;
export type Paper = keyof typeof PAPERS;

export const MAX_SIGN_STEPS = 4;
export const SIGN_TEXT_LIMITS = { title: 80, date: 40, invite: 120, message: 160, steps: 400, codeLabel: 20 } as const;

/** Places where people put Letter in the printer rather than A4. */
export function usualPaper(acceptLanguage: string | null): Paper {
  return /-(US|CA|MX|CO|CL|VE|PH)\b/i.test((acceptLanguage ?? '').split(',')[0] ?? '') ? 'letter' : 'a4';
}
