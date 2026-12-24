import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Suspense } from 'react';
import { SignStudio } from '@/components/host/signs/sign-studio';
import { QrCode } from '@/components/ui/qr-code';
import { buttonClass } from '@/components/ui/button';
import { chooseLocale } from '@/i18n/locales';
import { guestUrl, isLocalAddress } from '@/lib/guest-url';
import { usualPaper } from '@/lib/signs';
import { getAppUrl } from '@/server/app-url';
import { loadHostEvent } from '@/server/events/load';
import { suggestWords } from '@/server/print/words';

export const metadata: Metadata = { title: 'Signs' };

export default function SignsPage({ params }: PageProps<'/dashboard/events/[id]/qr'>) {
  return (
    <Suspense fallback={<div className="h-[50rem] bg-tint" />}>
      <Signs params={params} />
    </Suspense>
  );
}

async function Signs({ params }: Pick<PageProps<'/dashboard/events/[id]/qr'>, 'params'>) {
  const { event } = await loadHostEvent((await params).id);
  const [appUrl, acceptLanguage] = [await getAppUrl(), (await headers()).get('accept-language')];
  const link = guestUrl(appUrl, event);
  const codeFile = (format: 'svg' | 'png') => `/api/host/events/${event.id}/print?style=qr&format=${format}&download=1`;

  return (
    <>
      {isLocalAddress(appUrl) && (
        <p className="on-amber mb-8 bg-amber px-5 py-4">
          <strong>Do not print these yet.</strong> The code points to {new URL(appUrl).host}, which only this computer can open.
          Put the site online first, or open the dashboard through the address guests will use.
        </p>
      )}
      <SignStudio
        eventId={event.id}
        words={suggestWords(event, acceptLanguage)}
        firstLocale={chooseLocale(acceptLanguage).locale}
        firstPaper={usualPaper(acceptLanguage)}
      />
      <section className="mt-14 flex flex-col gap-x-10 gap-y-6 border-t-2 border-ink pt-8 sm:flex-row sm:items-center">
        <QrCode text={link} label={`QR code for ${event.title}`} className="w-40 flex-none border-2 border-ink" />
        <div>
          <h2 className="font-display text-xl">Just the code</h2>
          <p className="mt-2 max-w-lg">
            For your own invitations, menus or a designer. Keep the white border, and print it at least 2.5 cm (1 inch) wide.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a href={codeFile('svg')} className={buttonClass('outline')}>
              Download SVG
            </a>
            <a href={codeFile('png')} className={buttonClass('outline')}>
              Download PNG
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
