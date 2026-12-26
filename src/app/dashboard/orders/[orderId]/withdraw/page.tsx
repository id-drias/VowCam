import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { BuyerPage } from '@/components/host/orders/buyer-page';
import { buttonClass } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/field';
import { SubmitButton } from '@/components/ui/submit-button';
import { buyerStrings } from '@/i18n/buyer';
import { orderNumber } from '@/lib/orders';
import { requireHost } from '@/server/auth/session';
import { getBuyerLocale } from '@/server/buyer-locale';
import { withdrawAction } from '@/server/events/actions';
import { builtOn, canWithdraw, getOrder, listOrders, refundsInFull } from '@/server/payments/orders';

export async function generateMetadata(): Promise<Metadata> {
  return { title: buyerStrings(await getBuyerLocale()).withdrawPage.title };
}

/** Second step of withdrawing: the buyer checks who, what and where to, and confirms. No reasons asked, nothing offered to stay. */
export default function WithdrawPage({ params, searchParams }: PageProps<'/dashboard/orders/[orderId]/withdraw'>) {
  return (
    <Suspense fallback={<div className="h-112 bg-tint" />}>
      <Withdraw params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Withdraw({ params, searchParams }: PageProps<'/dashboard/orders/[orderId]/withdraw'>) {
  const { orderId } = await params;
  const host = await requireHost(`/dashboard/orders/${orderId}/withdraw`);
  const [order, orders, { problem }] = await Promise.all([getOrder(orderId, host.id), listOrders(host.id), searchParams]);
  if (!order) notFound();
  const locale = await getBuyerLocale();
  const { withdrawPage: words, ...strings } = buyerStrings(locale);
  const heading = <h1 className="font-display text-3xl sm:text-4xl">{words.title}</h1>;
  if (!canWithdraw(order)) {
    return (
      <BuyerPage locale={locale}>
        {heading}
        <p className="mt-6 max-w-xl text-lg">{order.payment.withdrawnAt ? words.already : words.over}</p>
        <Link href="/dashboard/orders" className={buttonClass('outline', 'md', 'mt-6')}>
          {strings.yourOrders}
        </Link>
      </BuyerPage>
    );
  }

  const covered = [order, ...builtOn(order, orders)];
  const cents = covered.reduce((sum, { payment }) => sum + payment.amountCents, 0);
  return (
    <BuyerPage locale={locale}>
      {heading}
      <form action={withdrawAction.bind(null, orderId)} className="mt-6 max-w-2xl">
      {problem === 'details' && (
        <p role="alert" className="mb-5 border-2 border-red bg-red-tint px-4 py-3 font-semibold text-red">
          {words.details}
        </p>
      )}
      <p className="text-lg">{words.statement}</p>
      <ul className="mt-3 divide-y-2 divide-tint-2 border-y-2 border-tint-2">
        {covered.map(({ payment }) => (
          <li key={payment.id} className="py-3">
            <strong>{strings.pass(payment.tier)}</strong>
            {words.order(payment.eventTitle, orderNumber(payment.id), strings.day(payment.paidAt), strings.price(payment.amountCents))}
          </li>
        ))}
      </ul>
      {covered.length > 1 && <p className="mt-3">{words.together}</p>}
      <p className="mt-5">
        {cents === 0
          ? words.nothingPaid
          : covered.every(refundsInFull)
            ? words.allBack(strings.price(cents))
            : words.fairShare}
        {order.event && ` ${words.eventStays}`}
      </p>
      <div className="mt-7 space-y-6">
        <Field label={words.name} htmlFor="name">
          <input id="name" name="name" defaultValue={host.name} required minLength={2} maxLength={120} autoComplete="name" className={inputClass} dir="auto" />
        </Field>
        <Field label={words.email} htmlFor="email" hint={words.emailHint}>
          <input id="email" name="email" type="email" defaultValue={order.payment.buyerEmail ?? host.email} required maxLength={200} autoComplete="email" className={inputClass} aria-describedby="email-note" />
        </Field>
      </div>
      <div className="mt-7 flex flex-wrap gap-3">
        <SubmitButton size="lg" pendingLabel={words.sending}>
          {words.confirm}
        </SubmitButton>
        <Link href="/dashboard/orders" className={buttonClass('outline', 'lg')}>
          {words.back}
        </Link>
      </div>
      </form>
    </BuyerPage>
  );
}
