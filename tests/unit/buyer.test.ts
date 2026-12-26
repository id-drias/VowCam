import { describe, expect, it } from 'vitest';
import { BUYER_LOCALES, buyerLocaleFrom, buyerStrings } from '@/i18n/buyer';
import { privacySections } from '@/i18n/buyer/privacy';
import { termsAsText, termsSections } from '@/i18n/buyer/terms';
import { TERMS_VERSION } from '@/lib/orders';
import { TIER_ORDER } from '@/lib/plans';

const [en, fr] = [buyerStrings('en'), buyerStrings('fr')];
const from = (headers: Record<string, string>) => buyerLocaleFrom(new Headers(headers));

describe('the language somebody buys in', () => {
  it.each([
    ['fr-FR,fr;q=0.9,en;q=0.8', 'fr'],
    ['fr-CA', 'fr'],
    ['en-GB,fr;q=0.5', 'en'],
    // We do not sell in German or Spanish: the next one on their list counts.
    ['de-DE,es;q=0.9,fr;q=0.5,en;q=0.3', 'fr'],
    ['de', 'en'],
    ['', 'en'],
  ])('%s gives %s', (header, locale) => expect(from({ 'accept-language': header })).toBe(locale));

  it('is the one they picked, if we sell in it', () => {
    expect(from({ 'accept-language': 'fr', cookie: 'a=b; buyer_locale=en; c=d' })).toBe('en');
    expect(from({ 'accept-language': 'fr', cookie: 'buyer_locale=de' })).toBe('fr');
    expect(from({ 'accept-language': 'en', cookie: 'not_buyer_locale=fr' })).toBe('en');
  });
});

/** Every text in a tree of texts, with functions filled in. */
function texts(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (typeof value === 'function') {
    if (/\.(price|day|moment|brings|pass|product|upgrade)$/.test(path) && !/(confirmed|orderPage)\./.test(path)) return [];
    return texts((value as (...args: string[]) => unknown)('AAA', 'BBB', 'CCC', 'DDD', 'EEE'), `${path}()`);
  }
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, each]) => texts(each, `${path}.${key}`));
  return [];
}
const numbers = (text: string) => (text.match(/\d+/g) ?? []).map(Number).sort((a, b) => a - b);

describe('both languages', () => {
  it('have the same texts, with the same names and numbers in them', () => {
    // The passes have a test of their own below.
    const [english, french] = [texts({ ...en, plans: null }), texts({ ...fr, plans: null })];
    expect(english.length).toBeGreaterThan(100);
    expect(french.map(([path]) => path)).toEqual(english.map(([path]) => path));
    english.forEach(([path, text], index) => {
      const other = french[index]![1];
      expect(numbers(other), path).toEqual(numbers(text));
      for (const filled of ['AAA', 'BBB', 'CCC', 'DDD', 'EEE']) expect(other.includes(filled), `${path} ${filled}`).toBe(text.includes(filled));
    });
  });

  it('promise the same in every pass', () => {
    for (const to of TIER_ORDER) {
      for (const start of TIER_ORDER.slice(0, TIER_ORDER.indexOf(to))) {
        const [english, french] = [en.brings(start, to), fr.brings(start, to)];
        expect(french.map(numbers)).toEqual(english.map(numbers));
      }
      expect(fr.plans[to].features.map(numbers)).toEqual(en.plans[to].features.map(numbers));
    }
  });

  it.each([
    ['terms', termsSections],
    ['privacy policy', privacySections],
  ])('have the same %s, block by block', (_name, sections) => {
    const [english, french] = [sections('en'), sections('fr')];
    const shape = (sections: typeof english) => sections.map(({ body }) => body.map((block) => (typeof block === 'string' ? 1 : block.length)));
    const facts = (sections: typeof english) => sections.map(({ body }) => body.map((block) => [numbers([block].flat().join(' ')), [block].flat().join(' ').split('{support}').length]));
    expect(shape(french)).toEqual(shape(english));
    expect(facts(french)).toEqual(facts(english));
  });

  it.each(BUYER_LOCALES)('say everything in the email that the page says (%s)', (locale) => {
    const text = termsAsText(locale);
    expect(text).toContain(TERMS_VERSION);
    expect(text).not.toContain('{support}');
    expect(text).toContain(buyerStrings(locale).withdrawHere);
    for (const { heading, body } of termsSections(locale)) {
      expect(text).toContain(heading.toUpperCase());
      for (const line of body.flat()) expect(text).toContain(line.replaceAll('{support}', 'hello@example.com'));
    }
  });
});

describe('French', () => {
  it('writes prices, days and moments the French way', () => {
    expect(fr.price(3900)).toBe('39\u00a0€');
    expect(fr.price(3950)).toBe('39,50\u00a0€');
    expect(fr.day(new Date('2027-06-01T10:00:00Z'))).toBe('1er juin 2027');
    expect(fr.day(new Date('2027-08-11T10:00:00Z'))).toBe('11 août 2027');
    expect(fr.moment(new Date('2027-06-01T09:05:00Z'))).toBe('1er juin 2027 à 11:05 (heure de Paris)');
  });

  it('labels the button as the French decree says', () => expect(fr.withdrawHere).toBe('Renoncer au contrat ici'));

  it('never lets a line break before : ; ? ! or inside quotes', () => {
    const all = [...texts(fr).map(([, text]) => text), ...fr.brings('free', 'pro'), termsAsText('fr'), ...privacySections('fr').flatMap(({ heading, body }) => [heading, ...body.flat()])];
    for (const text of all) {
      expect(text).not.toMatch(/ [:;?!»]|« |\d (Go|jours|secondes|€)/);
      expect(text).not.toMatch(/[^\s\u00a0][?!»]|«[^\u00a0]/);
      // Straight apostrophes are typing, not French.
      expect(text).not.toMatch(/'/);
    }
  });
});
