'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { useGuest } from '@/client/guest/use-guest';
import { registerServiceWorker, rememberThisPage } from '@/client/register-sw';
import { goToHash, useHash } from '@/client/use-hash';
import { GUEST_STRINGS } from '@/i18n/guest';
import { directionOf, type Locale } from '@/i18n/locales';
import { textOn } from '@/lib/color';
import type { GuestStateView } from '@/lib/guest-view';
import { CameraScreen } from './camera/camera-screen';
import { GuestProvider } from './context';
import { Gallery } from './gallery/gallery';
import { QueueStatus } from './queue-status';
import { Welcome } from './welcome';

interface GuestAppProps {
  initial: GuestStateView;
  accessKey: string | null;
  locale: Locale;
  formatTag: string;
}

const PHOTOS = 'photos';

/** The whole guest side lives on one page, so it keeps working after the signal is gone. */
export function GuestApp({ initial, accessKey, locale: firstLocale, formatTag: firstTag }: GuestAppProps) {
  const guest = useGuest(initial, accessKey);
  const [locale, setLocale] = useState(firstLocale);
  const { event, session } = guest;

  // "#photos" is the gallery and "#photos/<id>" one picture, so the back button works as people expect.
  const [screen] = useHash().split('/');
  const onPhotos = screen === PHOTOS;
  const show = (photos: boolean) => {
    goToHash(photos ? PHOTOS : '');
    window.scrollTo(0, 0);
  };

  useEffect(() => registerServiceWorker(), []);

  // Once in, save the page again a moment later, when the camera's own files have loaded too.
  const joined = session !== null;
  useEffect(() => {
    if (!joined) return;
    const timer = setTimeout(() => void rememberThisPage(), 4000);
    return () => clearTimeout(timer);
  }, [joined]);

  function changeLocale(next: Locale) {
    setLocale(next);
    document.cookie = `guest_locale=${next}; path=/; max-age=${365 * 24 * 60 * 60}; samesite=lax`;
  }

  const formatTag = locale === firstLocale ? firstTag : locale === 'ar' ? 'ar-u-nu-latn' : locale;
  const value = { guest, t: GUEST_STRINGS[locale], locale, formatTag, serverTime: initial.serverTime };
  const style = { '--sleeve': event.accentColor, '--print': textOn(event.accentColor) } as CSSProperties;
  const ready = session !== null && !guest.isBlocked;

  return (
    <GuestProvider value={value}>
      <div dir={directionOf(locale)} lang={locale} style={style}>
        {onPhotos ? (
          <Gallery onCamera={() => show(false)} joined={ready} />
        ) : ready && (event.isActive || guest.waiting.length > 0) ? (
          <CameraScreen onPhotos={() => show(true)} queueStatus={<QueueStatus />} />
        ) : (
          <Welcome onEnter={() => show(false)} onLook={() => show(true)} onLocale={changeLocale} />
        )}
      </div>
    </GuestProvider>
  );
}
