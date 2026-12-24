import type { FilmLook } from './event-rules';

export interface FilmStock {
  look: FilmLook;
  name: string;
  description: string;
  /** Quick stand-in for the real grading, good enough for small previews. */
  cssFilter: string;
}

export const FILM_STOCKS: readonly FilmStock[] = [
  {
    look: 'golden',
    name: 'Golden 400',
    description: 'Warm skin, soft shadows, a bit of grain',
    cssFilter: 'sepia(0.5) saturate(1.5) contrast(1.02) brightness(1.05)',
  },
  {
    look: 'party',
    name: 'Party 800',
    description: 'Punchy flash, cool shadows, more grain',
    cssFilter: 'contrast(1.28) saturate(1.2) brightness(1.06) hue-rotate(-6deg)',
  },
  {
    look: 'mono',
    name: 'Mono 400',
    description: 'Black and white with deep blacks',
    cssFilter: 'grayscale(1) contrast(1.22)',
  },
  { look: 'clean', name: 'No film look', description: 'Straight from the phone camera', cssFilter: 'none' },
];

export function filmStock(look: FilmLook): FilmStock {
  return FILM_STOCKS.find((stock) => stock.look === look) ?? FILM_STOCKS[0]!;
}

export const SHOT_IDEAS = [
  'Someone laughing with their mouth full',
  'The best shoes on the dance floor',
  'Three generations in one picture',
  'The couple when they think nobody is looking',
  'Your table, from under the table',
  'A hug that lasts too long',
  'The first person to cry',
  'Whoever is dancing with the kids',
] as const;
