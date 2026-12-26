import { BUYER_LOCALES, type BuyerLocale } from '@/i18n/buyer/locale';
import { LOCALE_NAMES } from '@/i18n/locales';
import { chooseLocaleAction } from '@/server/auth/actions';

/**
 * Offers the other language, written in itself, so people can find theirs whatever is on screen now. A form rather than a
 * script, so that it also works while the page is still loading.
 */
export function BuyerLanguage({ locale }: { locale: BuyerLocale }) {
  return (
    <div className="mb-3 flex justify-end">
      {BUYER_LOCALES.filter((other) => other !== locale).map((other) => (
        <form key={other} action={chooseLocaleAction.bind(null, other)}>
          <button type="submit" lang={other} className="min-h-11 px-1 font-semibold text-blue underline underline-offset-2">
            {LOCALE_NAMES[other]}
          </button>
        </form>
      ))}
    </div>
  );
}
