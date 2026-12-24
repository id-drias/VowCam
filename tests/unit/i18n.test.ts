import { describe, expect, it } from 'vitest';
import { GUEST_STRINGS } from '@/i18n/guest';
import { chooseLocale, LOCALES } from '@/i18n/locales';

describe('choosing a language', () => {
  it.each([
    ['fr-FR,fr;q=0.9,en;q=0.8', 'fr', 'fr-FR'],
    ['de-DE,de;q=0.9,es-MX;q=0.5', 'es', 'es-MX'],
    ['en;q=0.3,ar-DZ;q=0.9', 'ar', 'ar-DZ-u-nu-latn'],
    ['en-GB', 'en', 'en-GB'],
    ['ja', 'en', 'en'],
    ['', 'en', 'en'],
    ['<script>', 'en', 'en'],
  ])('%s gives %s', (header, locale, formatTag) => expect(chooseLocale(header)).toEqual({ locale, formatTag }));

  it('remembers what the guest picked', () => {
    expect(chooseLocale('fr-FR', 'ar').locale).toBe('ar');
    expect(chooseLocale('fr-FR', 'klingon').locale).toBe('fr');
  });
});

describe('guest wording', () => {
  it('has the same entries in every language, none of them empty', () => {
    const keys = Object.keys(GUEST_STRINGS.en).sort();
    for (const locale of LOCALES) {
      expect(Object.keys(GUEST_STRINGS[locale]).sort(), locale).toEqual(keys);
      expect(Object.keys(GUEST_STRINGS[locale].reasons).sort(), locale).toEqual(Object.keys(GUEST_STRINGS.en.reasons).sort());
      for (const [key, value] of Object.entries(GUEST_STRINGS[locale])) {
        if (typeof value === 'string') expect(value.trim(), `${locale}.${key}`).not.toBe('');
      }
    }
  });

  it('uses real plural forms', () => {
    expect(GUEST_STRINGS.en.shotsEach(1)).toBe('You get 1 shot.');
    expect(GUEST_STRINGS.ar.shotsEach(2)).toBe('لديك لقطتان.');
    expect(GUEST_STRINGS.ar.shotsEach(5)).toBe('لديك 5 لقطات.');
    expect(GUEST_STRINGS.ar.shotsEach(25)).toBe('لديك 25 لقطة.');
  });
});
