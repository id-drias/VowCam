import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { BuyerPage } from '@/components/host/orders/buyer-page';
import { buttonClass } from '@/components/ui/button';
import { buyerStrings, type BuyerStrings } from '@/i18n/buyer';
import { isWithinWithdrawal, lastWithdrawalDay, orderNumber } from '@/lib/orders';
import { requireHost } from '@/server/auth/session';
import { getBuyerLocale } from '@/server/buyer-locale';
import { canWithdraw, listOrders, type Order } from '@/server/payments/orders';

export async function generateMetadata(): Promise<Metadata> {
  return { title: buyerStrings(await getBuyerLocale()).yourOrders };
}

export default function OrdersPage({ searchParams }: PageProps<'/dashboard/orders'>) {
  return (
    <Suspense fallback={<div className="h-80 bg-tint" />}>
      <Orders searchParams={searchParams} />
    </Suspense>
  );
}

async function Orders({ searchParams }: Pick<PageProps<'/dashboard/orders'>, 'searchParams'>) {
  const host = await requireHost('/dashboard/orders');
  const [orders, { withdrawn }] = await Promise.all([listOrders(host.id), searchParams]);
  const done = orders.find(({ payment }) => payment.id === withdrawn && payment.withdrawnAt);
  const now = new Date();
  const locale = await getBuyerLocale();
  const strings = buyerStrings(locale);
  const words = strings.ordersPage;
  return (
    <BuyerPage locale={locale}>
      <h1 className="font-display text-3xl sm:text-4xl">{strings.yourOrders}</h1>
      {done && (
        <p role="status" className="mt-8 max-w-2xl bg-blue px-6 py-4 text-lg text-white">
          <strong>{words.receivedTitle}</strong> {words.received(done.payment.withdrawalEmail ?? '')}
        </p>
      )}
      {orders.length === 0 ? (
        <p className="mt-6 max-w-xl text-lg">{words.none}</p>
      ) : (
        <ul className="mt-8 space-y-5">
          {orders.map((order) => (
            <OrderCard key={order.payment.id} order={order} now={now} strings={strings} />
          ))}
        </ul>
      )}
    </BuyerPage>
  );
}

function OrderCard({ order, now, strings }: { order: Order; now: Date; strings: BuyerStrings }) {
  const { payment, event } = order;
  const number = orderNumber(payment.id);
  const words = strings.ordersPage;
  return (
    <li className="border-2 border-ink bg-white px-5 py-5 sm:px-7">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="font-display text-xl">
          {strings.pass(payment.tier)} <span className="font-sans text-base text-ink-soft">{number}</span>
        </h2>
        <p className="font-display text-xl">{strings.price(payment.amountCents)}</p>
      </div>
      <p className="mt-1">
        {words.forEvent}{' '}
        {event ? <Link href={`/dashboard/events/${event.id}`} className="font-semibold text-blue underline underline-offset-2">{event.title}</Link> : words.deletedEvent(payment.eventTitle)}
        , {words.paidOn(strings.day(payment.paidAt))}
      </p>
      <p className="mt-1 font-semibold">{describe(order, now, strings)}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        {canWithdraw(order, now) && (
          <Link href={`/dashboard/orders/${payment.id}/withdraw`} className={buttonClass('primary')} aria-label={words.withdrawLabel(number)}>
            {strings.withdrawHere}
          </Link>
        )}
        {payment.provider === 'stripe' && (
          <a href={`/api/host/orders/${payment.id}/invoice`} target="_blank" rel="noreferrer" className={buttonClass('outline')}>
            {words.invoice}
          </a>
        )}
      </div>
    </li>
  );
}

function describe(order: Order, now: Date, { ordersPage: words, day }: BuyerStrings): string {
  const { status, withdrawnAt, refundDue, paidAt, boughtNothing } = order.payment;
  if (status === 'refunded') return withdrawnAt ? words.withdrawnAndRefunded(day(withdrawnAt)) : words.refunded;
  if (withdrawnAt) return refundDue ? words.refundComing(day(withdrawnAt)) : words.refundBeingWorkedOut(day(withdrawnAt));
  if (boughtNothing) return words.boughtNothing;
  if (isWithinWithdrawal(paidAt, now)) return words.until(day(lastWithdrawalDay(paidAt), 'UTC'));
  if (!canWithdraw(order, now)) return words.paid;
  return order.event ? words.untilFirstPhoto : words.noPhotoEver;
}
