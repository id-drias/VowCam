import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { CodeGate } from '@/components/guest/code-gate';
import { GuestApp } from '@/components/guest/guest-app';
import { BRAND } from '@/lib/brand';
import { getAppUrl } from '@/server/app-url';
import { getEventBySlug } from '@/server/events/queries';
import { tryKey } from '@/server/guest/access';
import { openGuestPage } from '@/server/guest/page';
import { CARD_SIZE } from '@/server/print/card';

type Props = PageProps<'/e/[slug]'>;

/** Galleries stay out of search engines and referrer logs, whoever asks. */
const PRIVATE: Metadata = {
  robots: { index: false, follow: false, noarchive: true },
  referrer: 'same-origin',
};

/** Someone who shares the full link has the code anyway, so the preview may say whose camera it is. Never any photos. */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  await connection();
  const [{ slug }, { k }] = await Promise.all([params, searchParams]);
  const event = await getEventBySlug(slug);
  if (!event || !(await tryKey(event, k, await headers())).opens) return { ...PRIVATE, title: { absolute: 'Disposable camera' } };

  const { title } = event;
  // The hosts' own words, in their own language, if they wrote any.
  const description = event.welcomeMessage || 'Tap to open the camera. No app needed.';
  // An event that needs no code must not show it to everyone who reads the page's source.
  const query = event.requireJoinCode ? `?k=${event.joinCode}` : '';
  const image = { url: `${await getAppUrl()}/api/e/${slug}/card${query}`, ...CARD_SIZE, alt: title };
  return {
    ...PRIVATE,
    title: { absolute: title },
    description,
    manifest: `/e/${slug}/manifest.webmanifest${query}`,
    appleWebApp: { capable: true, title, statusBarStyle: 'black-translucent' },
    openGraph: { title, description, type: 'website', siteName: BRAND.name, images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export const viewport: Viewport = { themeColor: '#000000', viewportFit: 'cover' };

export default function GuestPage(props: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-tint" />}>
      <GuestEntry {...props} />
    </Suspense>
  );
}

async function GuestEntry(props: Props) {
  const { event, state, locale, formatTag } = await openGuestPage(props);
  if (!state) return <CodeGate slug={event.slug} locale={locale} />;
  return (
    <GuestApp
      initial={state}
      // Anyone let in already holds the code, so the page can use it to invite the next guest.
      accessKey={event.requireJoinCode ? event.joinCode : null}
      locale={locale}
      formatTag={formatTag}
    />
  );
}
