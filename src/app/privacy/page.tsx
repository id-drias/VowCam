import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BuyerLanguage } from '@/components/host/orders/buyer-language';
import { LegalPage } from '@/components/site/legal';
import { legalText } from '@/components/site/legal-text';
import { buyerStrings } from '@/i18n/buyer';
import { PRIVACY_UPDATED, privacySections } from '@/i18n/buyer/privacy';
import { getBuyerLocale } from '@/server/buyer-locale';

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = buyerStrings(await getBuyerLocale()).privacyPage;
  return { title, description };
}

export default function PrivacyPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Privacy />
    </Suspense>
  );
}

async function Privacy() {
  const locale = await getBuyerLocale();
  const { privacyPage: words, day } = buyerStrings(locale);
  return (
    <LegalPage
      locale={locale}
      top={<BuyerLanguage locale={locale} />}
      title={words.title}
      updated={day(new Date(PRIVACY_UPDATED))}
      intro={words.intro}
      sections={legalText(privacySections(locale))}
    />
  );
}
