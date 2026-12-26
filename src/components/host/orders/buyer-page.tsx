import type { ReactNode } from 'react';
import type { BuyerLocale } from '@/i18n/buyer/locale';
import { BuyerLanguage } from './buyer-language';

/** A page in the buyer's language, inside an area that is in English. */
export function BuyerPage({ locale, className, children }: { locale: BuyerLocale; className?: string; children: ReactNode }) {
  return (
    <div lang={locale} className={className}>
      <BuyerLanguage locale={locale} />
      {children}
    </div>
  );
}
