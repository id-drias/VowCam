import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { CodeGate } from '@/components/guest/code-gate';
import { LiveScreen } from '@/components/live/live-screen';
import { guestUrl } from '@/lib/guest-url';
import { getAppUrl } from '@/server/app-url';
import { openGuestPage } from '@/server/guest/page';

export const metadata: Metadata = {
  title: { absolute: 'Live screen' },
  robots: { index: false, follow: false, noarchive: true },
  referrer: 'same-origin',
};
export const viewport: Viewport = { themeColor: '#000000' };

export default function LivePage(props: PageProps<'/e/[slug]/live'>) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-black" />}>
      <Live {...props} />
    </Suspense>
  );
}

async function Live(props: PageProps<'/e/[slug]/live'>) {
  const { event, state, locale, formatTag } = await openGuestPage(props);
  if (!state) return <CodeGate slug={event.slug} locale={locale} path={`/e/${event.slug}/live`} />;
  return (
    <LiveScreen
      event={state.event}
      accessKey={event.requireJoinCode ? event.joinCode : null}
      link={guestUrl(await getAppUrl(), event)}
      serverTime={state.serverTime}
      locale={locale}
      formatTag={formatTag}
    />
  );
}
