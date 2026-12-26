import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { BuyerPage } from '@/components/host/orders/buyer-page';
import { OrderForm } from '@/components/host/orders/order-form';
import { buyerStrings } from '@/i18n/buyer';
import { TERMS_VERSION } from '@/lib/orders';
import { isUpgrade, upgradePriceCents } from '@/lib/plans';
import { sellerLines } from '@/lib/terms';
import { getBuyerLocale } from '@/server/buyer-locale';
import { config } from '@/server/env';
import { startCheckoutAction } from '@/server/events/actions';
import { paidTier } from '@/server/events/hand-off';
import { loadHostEvent } from '@/server/events/load';
import { lacksSeller, paymentMode } from '@/server/payments';
import { hasOpenWithdrawal } from '@/server/payments/orders';

export async function generateMetadata(): Promise<Metadata> {
  return { title: buyerStrings(await getBuyerLocale()).orderPage.title };
}

/** Everything a buyer has to know before they are bound, on one page with the button that binds them. */
export default function OrderPage({ params, searchParams }: PageProps<'/dashboard/events/[id]/pass/order'>) {
  return (
    <Suspense fallback={<div className="h-[34rem] border-2 border-tint-2" />}>
      <Order params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Order({ params, searchParams }: PageProps<'/dashboard/events/[id]/pass/order'>) {
  const { event } = await loadHostEvent((await params).id);
  const { pick, problem } = await searchParams;
  const tier = paidTier(pick);
  const passPage = `/dashboard/events/${event.id}/pass`;
  if (!tier || !isUpgrade(event.tier, tier) || (await hasOpenWithdrawal(event.id))) redirect(passPage);

  const locale = await getBuyerLocale();
  const { orderPage: words, plans, brings, consents, ...strings } = buyerStrings(locale);
  const price = strings.price(upgradePriceCents(event.tier, tier));
  const { taxNote } = config();
  const closed = paymentMode() === 'unavailable' || lacksSeller();
  return (
    <BuyerPage locale={locale} className="max-w-2xl">
      <h2 className="font-display text-2xl">{words.title}</h2>
      {typeof problem === 'string' && words.problems[problem] && (
        <p role="alert" className="mt-5 border-2 border-red bg-red-tint px-4 py-3 font-semibold text-red">
          {words.problems[problem]}
        </p>
      )}
      <dl className="mt-6 border-2 border-ink [&>div]:grid [&>div]:gap-x-6 [&>div]:gap-y-1 [&>div]:px-5 [&>div]:py-4 [&>div+div]:border-t-2 [&>div+div]:border-tint-2 sm:[&>div]:grid-cols-[9rem_1fr] [&_dt]:font-semibold">
        <div>
          <dt>{words.pass}</dt>
          <dd>
            <p className="font-display text-lg">{plans[tier].name}</p>
            {event.tier !== 'free' && <p>{words.upgradeFrom(plans[event.tier].name)}</p>}
            <ul className="mt-2 list-disc space-y-1 ps-5">
              {brings(event.tier, tier).map((feature) => (
                <li key={feature}>{feature}</li>
              ))}
            </ul>
            {event.mode === 'disposable' && <p className="mt-3">{strings.passPage.photosOnly}</p>}
          </dd>
        </div>
        <div>
          <dt>{words.event}</dt>
          <dd dir="auto">{event.title}</dd>
        </div>
        <div>
          <dt>{words.total}</dt>
          <dd>
            <p className="font-display text-2xl leading-none">{price}</p>
            <p className="mt-1.5">
              {words.once}
              {taxNote && ` ${taxNote}`}
            </p>
          </dd>
        </div>
        <div>
          <dt>{words.runs}</dt>
          <dd>{words.runsText}</dd>
        </div>
        <div>
          <dt>{words.paying}</dt>
          <dd>{words.payingText}</dd>
        </div>
        <div>
          <dt>{words.mind}</dt>
          <dd>
            {words.mindText.before}{' '}
            <Link href="/dashboard/orders" className="font-semibold text-blue underline underline-offset-2">
              {words.mindText.link}
            </Link>
            {words.mindText.after}
          </dd>
        </div>
        <div>
          <dt>{words.soldBy}</dt>
          <dd>
            {sellerLines().map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </dd>
        </div>
      </dl>
      {closed && <p className="mt-6 font-semibold text-red">{words.closed}</p>}
      <OrderForm
        // Boxes ticked in one language say nothing about the other.
        key={locale}
        action={startCheckoutAction.bind(null, event.id, tier, TERMS_VERSION, locale)}
        buttonLabel={words.submit(price)}
        disabled={closed}
        consents={consents}
        readTerms={words.readTerms}
        pendingLabel={words.opening}
      />
      <p className="mt-5">
        <Link href={passPage} className="font-semibold text-blue underline underline-offset-2">
          {words.back}
        </Link>
      </p>
    </BuyerPage>
  );
}
