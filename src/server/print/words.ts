import 'server-only';
import { chooseLocale, LOCALES, type Locale } from '@/i18n/locales';
import { SIGN_WORDS } from '@/i18n/signs';
import type { SignText } from '@/lib/signs';
import type { EventRow } from '@/server/db/schema';

/** Ready-made wording in every language, with the event's own numbers and dates filled in. */
export function suggestWords(event: EventRow, acceptLanguage: string | null): Record<Locale, SignText> {
  const inLocale = (locale: Locale): SignText => {
    const words = SIGN_WORDS[locale];
    const { formatTag } = chooseLocale(acceptLanguage, locale);
    const format = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(formatTag, { ...options, timeZone: event.timezone }).format(event.revealAt!);
    return {
      title: event.title,
      message: words.message,
      steps: words.steps({
        shots: event.shotLimitPerGuest,
        uploads: event.mode === 'hybrid',
        develops: event.revealAt && {
          day: format({ weekday: 'long', month: 'long', day: 'numeric' }),
          time: format({ hour: 'numeric', minute: '2-digit' }),
        },
      }),
      codeLabel: words.code,
    };
  };
  return Object.fromEntries(LOCALES.map((locale) => [locale, inLocale(locale)])) as Record<Locale, SignText>;
}
