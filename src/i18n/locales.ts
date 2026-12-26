export const LOCALES = ['en', 'fr', 'es', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', fr: 'Français', es: 'Español', ar: 'العربية' };

export const directionOf = (locale: Locale): 'ltr' | 'rtl' => (locale === 'ar' ? 'rtl' : 'ltr');

export interface LocaleChoice {
  locale: Locale;
  /** Full tag for dates, so a British phone says 10:00 and an American one 10:00 AM. */
  formatTag: string;
}

/** The languages a browser asks for, the most wanted first. */
export const preferredTags = (acceptLanguage: string | null): string[] =>
  (acceptLanguage ?? '')
    .split(',')
    .map((part) => {
      const [tag, quality] = part.trim().split(';q=');
      return { tag: tag ?? '', quality: quality ? Number(quality) : 1 };
    })
    .filter(({ tag }) => /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(tag))
    .sort((a, b) => b.quality - a.quality)
    .map(({ tag }) => tag);

/** Picks the first language on the phone's list that we have. */
export function chooseLocale(acceptLanguage: string | null, saved?: string | null): LocaleChoice {
  const wanted = preferredTags(acceptLanguage);

  const pick = (locale: Locale): LocaleChoice => {
    const regional = wanted.find((tag) => tag.toLowerCase().startsWith(locale)) ?? locale;
    // Maghreb and Gulf readers alike can read 0-9, and they match the digits on the camera.
    return { locale, formatTag: locale === 'ar' ? `${regional.split('-u-')[0]}-u-nu-latn` : regional };
  };

  if (saved && (LOCALES as readonly string[]).includes(saved)) return pick(saved as Locale);
  for (const tag of wanted) {
    const match = LOCALES.find((locale) => tag.toLowerCase().split('-')[0] === locale);
    if (match) return pick(match);
  }
  return pick('en');
}
