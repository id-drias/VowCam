import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PassTable } from '@/components/site/passes';
import { SubmitButton } from '@/components/ui/submit-button';
import { formatPrice, isUpgrade, PLANS, upgradePriceCents, type Tier } from '@/lib/plans';
import { startCheckoutAction } from '@/server/events/actions';
import { paidTier } from '@/server/events/hand-off';
import { loadHostEvent } from '@/server/events/load';
import { confirmStripeCheckout, paymentMode } from '@/server/payments';

export const metadata: Metadata = { title: 'Event pass' };

export default function PassPage({ params, searchParams }: PageProps<'/dashboard/events/[id]/pass'>) {
  return (
    <Suspense fallback={<div className="h-[34rem] border-2 border-tint-2" />}>
      <Pass params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Pass({ params, searchParams }: PageProps<'/dashboard/events/[id]/pass'>) {
  const { id } = await params;
  const { checkout, paid, pick } = await searchParams;
  const mode = paymentMode();

  // Coming back from Stripe: settle the order now in case the webhook is still on its way.
  let notice: 'paid' | 'pending' | null = paid === '1' ? 'paid' : null;
  if (mode === 'stripe' && typeof checkout === 'string') notice = await confirmStripeCheckout(checkout).catch(() => 'pending' as const);

  const { event } = await loadHostEvent(id);
  const picked = event.tier === 'free' ? paidTier(pick) : null;
  const buy = (tier: Tier) => startCheckoutAction.bind(null, event.id, tier);

  return (
    <>
      {notice === 'paid' && (
        <p role="status" className="mb-8 bg-blue px-6 py-4 text-lg font-semibold text-white">
          Payment received. This event is on the {PLANS[event.tier].name}.
        </p>
      )}
      {notice === 'pending' && (
        <p role="status" className="on-amber mb-8 bg-amber px-6 py-4 text-lg font-semibold">
          Your payment is still being confirmed. This page updates once it clears, and you can leave it safely.
        </p>
      )}
      {picked && (
        <p role="status" className="mb-8 max-w-2xl bg-tint px-6 py-4 text-lg">
          <strong>Your event is ready.</strong> You chose the {PLANS[picked].name}. Pay for it now, or{' '}
          <Link href={`/dashboard/events/${event.id}?new=1`} className="font-semibold text-blue underline underline-offset-2">
            try the camera first
          </Link>{' '}
          and come back before the day.
        </p>
      )}
      <p className="mb-8 max-w-2xl text-lg">
        This event is on the <strong>{PLANS[event.tier].name}</strong>. One payment covers the whole event, and upgrading
        costs only the difference.
      </p>
      <PassTable
        heading="h2"
        price={(tier) =>
          isUpgrade(event.tier, tier) && event.tier !== 'free' ? formatPrice(upgradePriceCents(event.tier, tier)) : null
        }
        action={(tier) => {
          if (tier === event.tier) return <p className="flex min-h-14 items-center font-semibold">Your current pass</p>;
          if (!isUpgrade(event.tier, tier)) return <p className="flex min-h-14 items-center text-ink-soft">Included in your pass</p>;
          return (
            <form action={buy(tier)}>
              <SubmitButton
                size="lg"
                className="w-full"
                variant={tier === (picked ?? 'standard') ? 'primary' : 'outline'}
                pendingLabel="Opening checkout"
                disabled={mode === 'unavailable'}
              >
                {`Upgrade for ${formatPrice(upgradePriceCents(event.tier, tier))}`}
              </SubmitButton>
            </form>
          );
        }}
      />
      {mode === 'test' && (
        <p className="mt-5 text-ink-soft">Stripe has no keys on this machine, so checkout is simulated and no money moves.</p>
      )}
      {mode === 'unavailable' && <p className="mt-5 font-semibold text-red">Payments are not set up on this server yet.</p>}
    </>
  );
}
