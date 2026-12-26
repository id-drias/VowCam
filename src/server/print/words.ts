import 'server-only';
import { chooseLocale, LOCALES, type Locale } from '@/i18n/locales';
import { SIGN_WORDS } from '@/i18n/signs';
import type { SignText } from '@/lib/signs';
import type { EventRow } from '@/server/db/schema';

/** "12 June 2027". The day has no time zone: it is the same date wherever the sign is printed. */
function eventDay(date: string, formatTag: string): string {
  const day = new Intl.DateTimeFormat(formatTag, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
  // French writes the first of the month as an ordinal, which Intl leaves out.
  return formatTag.startsWith('fr') ? day.replace(/^1 /, '1er ') : day;
}

/** Ready-made wording in every language, with the event's own numbers and dates filled in. */
export function suggestWords(event: EventRow, acceptLanguage: string | null): Record<Locale, SignText> {
  const inLocale = (locale: Locale): SignText => {
    const words = SIGN_WORDS[locale];
    const { formatTag } = chooseLocale(acceptLanguage, locale);
    const format = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(formatTag, { ...options, timeZone: event.timezone }).format(event.revealAt!);
    return {
      title: event.title,
      date: eventDay(event.eventDate, formatTag),
      invite: words.invite,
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
