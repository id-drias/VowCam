import type { MediaKind } from './media-rules';

export type Tier = 'free' | 'standard' | 'pro';

export interface Plan {
  tier: Tier;
  name: string;
  priceCents: number;
  /** null means unlimited. */
  maxGuests: number | null;
  maxMedia: number | null;
  mediaKinds: readonly MediaKind[];
  maxVideoSeconds: number;
  keepOriginals: boolean;
  removeBranding: boolean;
  summary: string;
  features: readonly string[];
}

export const CURRENCY = 'usd';

/** Prices and limits for every pass. The server enforces these numbers; the pricing page prints them. */
export const PLANS: Record<Tier, Plan> = {
  free: {
    tier: 'free',
    name: 'Trial roll',
    priceCents: 0,
    maxGuests: 10,
    maxMedia: 25,
    mediaKinds: ['PHOTO'],
    maxVideoSeconds: 0,
    keepOriginals: false,
    removeBranding: false,
    summary: 'Try the whole thing with a few friends before the day.',
    features: [
      '10 guests',
      '25 photos in total',
      'Film looks and timed reveal',
      'Printable QR signs and live screen',
      'Download everything as a ZIP',
    ],
  },
  standard: {
    tier: 'standard',
    name: 'Standard pass',
    priceCents: 3900,
    maxGuests: 150,
    maxMedia: null,
    mediaKinds: ['PHOTO', 'VIDEO'],
    maxVideoSeconds: 30,
    keepOriginals: false,
    removeBranding: false,
    summary: 'For most weddings. One payment, one event.',
    features: ['150 guests', 'Unlimited photos', 'Video clips up to 30 seconds'],
  },
  pro: {
    tier: 'pro',
    name: 'Pro pass',
    priceCents: 6900,
    maxGuests: null,
    maxMedia: null,
    mediaKinds: ['PHOTO', 'VIDEO', 'AUDIO'],
    maxVideoSeconds: 60,
    keepOriginals: true,
    removeBranding: true,
    summary: 'For big guest lists and keepsakes.',
    features: [
      'Unlimited guests',
      'Audio guestbook',
      'Video clips up to 60 seconds',
      'Unfiltered originals kept with every film photo',
      'Signs and gallery without our name on them',
    ],
  },
};

export const TIER_ORDER: readonly Tier[] = ['free', 'standard', 'pro'];

export function isUpgrade(from: Tier, to: Tier): boolean {
  return TIER_ORDER.indexOf(to) > TIER_ORDER.indexOf(from);
}

/** Moving from Standard to Pro costs the difference, not the full price. */
export function upgradePriceCents(from: Tier, to: Tier): number {
  return Math.max(0, PLANS[to].priceCents - PLANS[from].priceCents);
}

export function formatPrice(cents: number, locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: CURRENCY.toUpperCase(),
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}
