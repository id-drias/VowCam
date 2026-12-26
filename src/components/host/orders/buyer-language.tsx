'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { BUYER_COOKIE, BUYER_LOCALES, type BuyerLocale } from '@/i18n/buyer/locale';
import { LOCALE_NAMES } from '@/i18n/locales';

function remember(locale: BuyerLocale): void {
  document.cookie = `${BUYER_COOKIE}=${locale}; path=/; max-age=${365 * 24 * 60 * 60}; samesite=lax`;
}

/** Offers the other language, written in itself, so people can find theirs whatever is on screen now. */
export function BuyerLanguage({ locale }: { locale: BuyerLocale }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const choose = (next: BuyerLocale) => {
    remember(next);
    startTransition(() => router.refresh());
  };
  return (
    <div className="mb-3 flex justify-end">
      {BUYER_LOCALES.filter((other) => other !== locale).map((other) => (
        <button key={other} type="button" lang={other} disabled={isPending} onClick={() => choose(other)} className="min-h-11 px-1 font-semibold text-blue underline underline-offset-2">
          {LOCALE_NAMES[other]}
        </button>
      ))}
    </div>
  );
}
