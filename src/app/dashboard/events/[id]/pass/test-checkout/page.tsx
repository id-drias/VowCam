import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { buttonClass } from '@/components/ui/button';
import { SubmitButton } from '@/components/ui/submit-button';
import { payTestCheckoutAction } from '@/server/events/actions';
import { loadHostEvent } from '@/server/events/load';
import { paymentMode } from '@/server/payments';

export const metadata: Metadata = { title: 'Test checkout' };

/** Replaces Stripe's page when no keys are set. Never available on a production server. */
export default function TestCheckoutPage(props: PageProps<'/dashboard/events/[id]/pass/test-checkout'>) {
  return (
    <Suspense fallback={<div className="h-64 bg-tint" />}>
      <TestCheckout {...props} />
    </Suspense>
  );
}

async function TestCheckout({ params, searchParams }: PageProps<'/dashboard/events/[id]/pass/test-checkout'>) {
  const { event } = await loadHostEvent((await params).id);
  const { checkout } = await searchParams;
  if (paymentMode() !== 'test' || typeof checkout !== 'string') notFound();
  return (
    <div className="max-w-xl border-2 border-dashed border-ink px-6 py-8 sm:px-9">
      <h2 className="font-display text-2xl">Test checkout</h2>
      <p className="mt-3 text-lg">
        Hosts see Stripe’s payment page here once you add your keys. On this machine, the button below plays the part of a
        successful card payment.
      </p>
      <form action={payTestCheckoutAction.bind(null, event.id, checkout)} className="mt-7 flex flex-wrap gap-3">
        <SubmitButton size="lg" pendingLabel="Paying">
          Pretend to pay
        </SubmitButton>
        <Link href={`/dashboard/events/${event.id}/pass`} className={buttonClass('outline', 'lg')}>
          Cancel
        </Link>
      </form>
    </div>
  );
}
