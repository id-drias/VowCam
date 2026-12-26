import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { BuyerPage } from '@/components/host/orders/buyer-page';
import { PassTable } from '@/components/site/passes';
import { buttonClass } from '@/components/ui/button';
import { buyerStrings } from '@/i18n/buyer';
import { isUpgrade, upgradePriceCents, type Tier } from '@/lib/plans';
import { getBuyerLocale } from '@/server/buyer-locale';
import { paidTier } from '@/server/events/hand-off';
import { loadHostEvent } from '@/server/events/load';
import { confirmStripeCheckout, paymentMode } from '@/server/payments';
import { getOrderByCheckout, hasOpenWithdrawal } from '@/server/payments/orders';

export async function generateMetadata(): Promise<Metadata> {
  return { title: buyerStrings(await getBuyerLocale()).passPage.title };
}

export default function PassPage({ params, searchParams }: PageProps<'/dashboard/events/[id]/pass'>) {
  return (
    <Suspense fallback={<div className="h-[34rem] border-2 border-tint-2" />}>
      <Pass params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Pass({ params, searchParams }: PageProps<'/dashboard/events/[id]/pass'>) {
  const { id } = await params;
  const { checkout, pick } = await searchParams;
  const mode = paymentMode();
  const locale = await getBuyerLocale();
  const { passPage: words, ...strings } = buyerStrings(locale);
  const name = (tier: Tier) => strings.plans[tier].name;

  // Coming back from Stripe: settle the order now in case the webhook is still on its way.
  const isWaiting = mode === 'stripe' && typeof checkout === 'string' && (await confirmStripeCheckout(checkout).catch(() => 'pending')) === 'pending';

  const { event } = await loadHostEvent(id);
  const order = typeof checkout === 'string' ? await getOrderByCheckout(checkout, event.id) : null;
  // The address stays in the browser's history. What it says has to be true later on as well.
  const isPaid = order?.status === 'paid' && !order.withdrawnAt && !order.boughtNothing;
  const isEnding = await hasOpenWithdrawal(event.id);
  const picked = event.tier === 'free' ? paidTier(pick) : null;

  return (
    <BuyerPage locale={locale}>
      {isPaid && (
        <p role="status" className="mb-8 bg-blue px-6 py-4 text-lg font-semibold text-white">
          {words.paid(name(event.tier))} {order.confirmationSentAt ? words.confirmed : words.confirmationFollows}
        </p>
      )}
      {isWaiting && (
        <p role="status" className="on-amber mb-8 bg-amber px-6 py-4 text-lg font-semibold">
          {words.waiting}
        </p>
      )}
      {isEnding && (
        <p role="status" className="on-amber mb-8 bg-amber px-6 py-4 text-lg">
          <strong>{words.endingTitle}</strong> {words.ending.before}{' '}
          <Link href="/dashboard/orders" className="font-semibold underline underline-offset-2">
            {words.ending.link}
          </Link>
          {words.ending.after}
        </p>
      )}
      {picked && (
        <p role="status" className="mb-8 max-w-2xl bg-tint px-6 py-4 text-lg">
          <strong>{words.readyTitle}</strong> {words.ready(name(picked)).before}{' '}
          <Link href={`/dashboard/events/${event.id}?new=1`} className="font-semibold text-blue underline underline-offset-2">
            {words.ready(name(picked)).link}
          </Link>
          {words.ready(name(picked)).after}
        </p>
      )}
      <p className="mb-8 max-w-2xl text-lg">
        {words.current.before} <strong>{name(event.tier)}</strong>
        {words.current.after}
      </p>
      <PassTable
        heading="h2"
        words={buyerStrings(locale)}
        price={(tier) =>
          isUpgrade(event.tier, tier) && event.tier !== 'free' ? strings.price(upgradePriceCents(event.tier, tier)) : null
        }
        action={(tier) => {
          if (tier === event.tier) return <p className="flex min-h-14 items-center font-semibold">{words.currentPass}</p>;
          if (!isUpgrade(event.tier, tier)) return <p className="flex min-h-14 items-center text-ink-soft">{words.included}</p>;
          if (isEnding) return null;
          return (
            <Link
              href={`/dashboard/events/${event.id}/pass/order?pick=${tier}`}
              className={buttonClass(tier === (picked ?? 'standard') ? 'primary' : 'outline', 'lg', 'w-full')}
            >
              {words.upgradeFor(strings.price(upgradePriceCents(event.tier, tier)))}
            </Link>
          );
        }}
      />
      {event.mode === 'disposable' && <p className="mt-6 max-w-2xl">{words.photosOnly}</p>}
      {event.tier !== 'free' && (
        <p className="mt-6">
          {words.orders.before}{' '}
          <Link href="/dashboard/orders" className="font-semibold text-blue underline underline-offset-2">
            {words.orders.link}
          </Link>
          {words.orders.after}
        </p>
      )}
      {mode === 'test' && (
        <p className="mt-5 text-ink-soft">{words.testMode}</p>
      )}
      {mode === 'unavailable' && <p className="mt-5 font-semibold text-red">{words.unavailable}</p>}
    </BuyerPage>
  );
}
