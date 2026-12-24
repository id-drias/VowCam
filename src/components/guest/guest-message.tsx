'use client';

import type { ReactNode } from 'react';
import { useBrowserFact } from '@/client/use-browser-fact';
import { CameraFront } from '@/components/brand/camera-front';
import { GUEST_STRINGS, type GuestStrings } from '@/i18n/guest';
import { chooseLocale, directionOf, LOCALES, type Locale } from '@/i18n/locales';

/** The language the guest picked, or else their phone's. For pages that load without the rest of the guest app. */
function readLocale(): Locale {
  const saved = document.cookie.match(/(?:^|; )guest_locale=(\w+)/)?.[1];
  return chooseLocale(navigator.languages.join(','), LOCALES.find((locale) => locale === saved)).locale;
}

/** A full-page message for guests, in their own language. */
export function GuestMessage({ title, text, children }: { title: keyof GuestStrings; text: keyof GuestStrings; children?: (t: GuestStrings) => ReactNode }) {
  const locale = useBrowserFact(readLocale, 'en') as Locale;
  const t = GUEST_STRINGS[locale];
  return (
    <main dir={directionOf(locale)} lang={locale} className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <CameraFront title="" sleeve="#f0a428" className="mx-auto max-w-64" />
      <h1 className="mt-8 font-display text-3xl leading-tight">{t[title] as string}</h1>
      <p className="mt-3 text-lg">{t[text] as string}</p>
      {children?.(t)}
    </main>
  );
}
