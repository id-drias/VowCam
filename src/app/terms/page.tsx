import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BuyerLanguage } from '@/components/host/orders/buyer-language';
import { LegalPage } from '@/components/site/legal';
import { legalText } from '@/components/site/legal-text';
import { buyerStrings } from '@/i18n/buyer';
import { termsSections } from '@/i18n/buyer/terms';
import { TERMS_VERSION } from '@/lib/orders';
import { getBuyerLocale } from '@/server/buyer-locale';

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = buyerStrings(await getBuyerLocale()).termsPage;
  return { title, description };
}

export default function TermsPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Terms />
    </Suspense>
  );
}

async function Terms() {
  const locale = await getBuyerLocale();
  const { termsPage: words, day } = buyerStrings(locale);
  return (
    <LegalPage
      locale={locale}
      top={<BuyerLanguage locale={locale} />}
      title={words.title}
      updated={day(new Date(TERMS_VERSION))}
      intro={words.intro}
      sections={legalText(termsSections(locale))}
    />
  );
}
