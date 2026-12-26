import type { ReactNode } from 'react';
import { preloadHostFont } from '@/components/brand/host-font';
import { buyerStrings, type BuyerLocale } from '@/i18n/buyer';
import { BRAND } from '@/lib/brand';
import { PlainPage } from './plain-page';

interface LegalPageProps {
  title: string;
  updated: string;
  intro: string;
  sections: { heading: string; body: ReactNode }[];
  locale?: BuyerLocale;
  /** Above the title, such as a choice of language. */
  top?: ReactNode;
}

export function LegalPage({ title, updated, intro, sections, locale = 'en', top }: LegalPageProps) {
  preloadHostFont();
  return (
    <PlainPage locale={locale}>
      {top}
      {process.env.NODE_ENV !== 'production' && (
        <p className="on-amber mb-10 max-w-3xl bg-amber px-5 py-4">
          <strong>Draft, only visible in development.</strong> This text matches what the app does, but it is not legal advice.
          Have someone qualified check it for your country, and set NEXT_PUBLIC_LEGAL_NAME and NEXT_PUBLIC_LEGAL_ADDRESS.
        </p>
      )}
      <h1 className="font-display text-4xl leading-tight sm:text-5xl">{title}</h1>
      <p className="mt-6 max-w-2xl text-xl">{intro}</p>
      <div className="mt-12 border-t-2 border-ink">
        {sections.map(({ heading, body }) => (
          <section key={heading} className="grid gap-x-12 gap-y-3 border-b-2 border-tint-2 py-8 md:grid-cols-[16rem_minmax(0,42rem)]">
            <h2 className="font-display text-lg leading-snug">{heading}</h2>
            <div className="space-y-4 [&_a]:font-semibold [&_a]:text-blue [&_a]:underline [&_a]:underline-offset-2 [&_li]:ms-5 [&_li]:list-disc [&_ul]:space-y-2">
              {body}
            </div>
          </section>
        ))}
      </div>
      <p className="mt-8 text-ink-soft">
        {BRAND.legalName}
        {BRAND.legalAddress && `, ${BRAND.legalAddress}`}. {buyerStrings(locale).termsPage.lastChanged(updated)}
      </p>
    </PlainPage>
  );
}

export const SupportLink = () => <a href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a>;
