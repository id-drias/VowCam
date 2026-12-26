import clsx from 'clsx';
import type { ReactNode } from 'react';
import { buyerStrings, type BuyerStrings } from '@/i18n/buyer';
import { PLANS, TIER_ORDER, type Tier } from '@/lib/plans';

const HEADERS: Record<Tier, string> = { free: 'bg-tint', standard: 'bg-blue text-white', pro: 'bg-amber' };

interface PassTableProps {
  /** What goes at the foot of each column: a link on the site, a buy button in the dashboard. */
  action: (tier: Tier) => ReactNode;
  price?: (tier: Tier) => ReactNode;
  /** One below the heading above the table. */
  heading?: 'h2' | 'h3';
  words?: BuyerStrings;
}

/** Three columns of one printed order form rather than three floating cards. */
export function PassTable({ action, price, heading: Heading = 'h3', words = buyerStrings('en') }: PassTableProps) {
  return (
    <div className="grid border-2 border-ink lg:grid-cols-3">
      {TIER_ORDER.map((tier, index) => {
        const plan = words.plans[tier];
        const { priceCents } = PLANS[tier];
        const previous = TIER_ORDER[index - 1];
        return (
          <section
            key={tier}
            aria-labelledby={`pass-${tier}`}
            className={clsx('flex flex-col', index > 0 && 'border-t-2 border-ink lg:border-t-0 lg:border-s-2')}
          >
            <div className={clsx('px-6 py-4', HEADERS[tier])}>
              <Heading id={`pass-${tier}`} className="font-display text-xl">
                {plan.name}
              </Heading>
            </div>
            <div className="flex grow flex-col px-6 pt-6 pb-7">
              <p className="font-display text-5xl leading-none">{price?.(tier) ?? words.price(priceCents)}</p>
              <p className="mt-2 text-sm text-ink-soft">{priceCents === 0 ? words.table.noCard : words.table.once}</p>
              <p className="mt-4">{plan.summary}</p>
              {previous && <p className="mt-5 font-semibold">{words.table.everythingIn(words.plans[previous].name)}</p>}
              <ul className={clsx('space-y-2.5', previous ? 'mt-3' : 'mt-5')}>
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2.5">
                    <svg viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 flex-none" aria-hidden="true">
                      <path d="M3 13.5 8.5 19 21 4.5" className="fill-none stroke-blue" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-7">{action(tier)}</div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
