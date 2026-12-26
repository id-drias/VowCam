import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { DeleteAccount } from '@/components/host/delete-account';
import { BuyerPage } from '@/components/host/orders/buyer-page';
import { buyerStrings } from '@/i18n/buyer';
import { requireHost } from '@/server/auth/session';
import { getBuyerLocale } from '@/server/buyer-locale';
import { listHostEvents } from '@/server/events/queries';
import { canWithdraw, listOrders } from '@/server/payments/orders';

export async function generateMetadata(): Promise<Metadata> {
  return { title: buyerStrings(await getBuyerLocale()).accountPage.title };
}

export default function AccountPage({ searchParams }: PageProps<'/dashboard/account'>) {
  return (
    <Suspense fallback={<div className="h-80 bg-tint" />}>
      <Account searchParams={searchParams} />
    </Suspense>
  );
}

async function Account({ searchParams }: Pick<PageProps<'/dashboard/account'>, 'searchParams'>) {
  const host = await requireHost('/dashboard/account');
  const [events, orders, { problem }, locale] = await Promise.all([listHostEvents(host.id), listOrders(host.id), searchParams, getBuyerLocale()]);
  const words = buyerStrings(locale).accountPage;
  return (
    <BuyerPage locale={locale}>
      <h1 className="font-display text-3xl sm:text-4xl">{words.title}</h1>
      <p className="mt-4 text-lg break-words">{words.signedInAs(host.email)}</p>
      <section className="mt-12 max-w-2xl border-2 border-red px-6 py-7 sm:px-8">
        <h2 className="font-display text-xl text-red">{words.deleteTitle}</h2>
        <p className="mt-2">
          {words.deletes(events.length)} {events.some((event) => event.mediaCount > 0) && words.downloadFirst}
        </p>
        {orders.some((order) => canWithdraw(order)) && (
          <p className="mt-3 font-semibold">
            {words.canWithdraw.before}{' '}
            <Link href="/dashboard/orders" className="text-blue underline underline-offset-2">
              {words.canWithdraw.link}
            </Link>
            {words.canWithdraw.after}
          </p>
        )}
        {orders.length > 0 && <p className="mt-3">{words.books}</p>}
        <DeleteAccount
          email={host.email}
          label={words.typeEmail(host.email)}
          confirm={words.confirm}
          deleting={words.deleting}
          error={problem === 'email' ? words.wrong : undefined}
        />
      </section>
    </BuyerPage>
  );
}
