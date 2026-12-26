import type { Metadata } from 'next';
import { Suspense, type ReactNode } from 'react';
import { BuyerLanguage } from '@/components/host/orders/buyer-language';
import { LegalPage, SupportLink } from '@/components/site/legal';
import { buyerStrings } from '@/i18n/buyer';
import { termsSections } from '@/i18n/buyer/terms';
import { TERMS_VERSION } from '@/lib/orders';
import type { TermsBlock } from '@/lib/terms';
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
      sections={termsSections(locale).map(({ heading, body }) => ({ heading, body: body.map((block, index) => <Block key={index} block={block} />) }))}
    />
  );
}

function Block({ block }: { block: TermsBlock }) {
  if (typeof block === 'string') return <p>{withSupportLink(block)}</p>;
  return (
    <ul>
      {block.map((line) => (
        <li key={line}>{withSupportLink(line)}</li>
      ))}
    </ul>
  );
}

function withSupportLink(text: string): ReactNode {
  return text.split('{support}').flatMap((part, index) => (index === 0 ? [part] : [<SupportLink key={index} />, part]));
}
