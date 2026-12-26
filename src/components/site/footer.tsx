import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { buyerStrings, type BuyerLocale } from '@/i18n/buyer';
import { BRAND } from '@/lib/brand';

export function SiteFooter({ locale = 'en' }: { locale?: BuyerLocale }) {
  const { footer } = buyerStrings(locale);
  return (
    <footer className="bg-ink text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-10 gap-y-6 px-5 py-10 sm:px-8">
        <Logo />
        <nav aria-label={footer.label} className="flex flex-wrap gap-x-7 gap-y-2 font-semibold">
          <Link href="/privacy" className="inline-flex min-h-11 items-center hover:underline">
            {footer.privacy}
          </Link>
          <Link href="/terms" className="inline-flex min-h-11 items-center hover:underline">
            {footer.terms}
          </Link>
          <Link href="/dashboard/orders" className="inline-flex min-h-11 items-center hover:underline">
            {footer.withdraw}
          </Link>
          <a href={`mailto:${BRAND.supportEmail}`} className="inline-flex min-h-11 items-center hover:underline">
            {BRAND.supportEmail}
          </a>
        </nav>
      </div>
    </footer>
  );
}
