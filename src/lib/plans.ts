import type { MediaKind } from './media-rules';

export type Tier = 'free' | 'standard' | 'pro';

export interface Plan {
  tier: Tier;
  name: string;
  priceCents: number;
  /** null means unlimited. */
  maxGuests: number | null;
  maxMedia: number | null;
  /** For all files of the event together. */
  maxStorageBytes: number;
  /** For one guest, so that nobody can use up everyone's storage. */
  maxGuestBytes: number;
  /** How long photos stay after the event. See lib/retention.ts. */
  keptDays: number;
  mediaKinds: readonly MediaKind[];
  maxVideoSeconds: number;
  keepOriginals: boolean;
  removeBranding: boolean;
  summary: string;
  features: readonly string[];
}

export const CURRENCY = 'eur';

const GB = 1024 ** 3;
/** "50 GB", for limits. They are whole numbers. */
export const gigabytes = (bytes: number, unit = ' GB'): string => `${bytes / GB}${unit}`;

/** "12 months" in words, and never a day less. */
const YEAR_DAYS = 366;

/**
 * Prices and limits for every pass. The server enforces these numbers; the pricing page prints them.
 * The website lists the same names, prices and limits in lib/vowcamData.ts and dictionaries/, and buyers read them in
 * French from i18n/buyer/fr.ts, so change all of them.
 */
export const PLANS: Record<Tier, Plan> = {
  free: {
    tier: 'free',
    name: 'Intimate',
    priceCents: 0,
    maxGuests: 10,
    maxMedia: 25,
    maxStorageBytes: 1 * GB,
    maxGuestBytes: 1 * GB,
    keptDays: 30,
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
      'Photos stay online for 30 days',
    ],
  },
  standard: {
    tier: 'standard',
    name: 'Signature',
    priceCents: 3900,
    maxGuests: 150,
    maxMedia: null,
    maxStorageBytes: 50 * GB,
    maxGuestBytes: 5 * GB,
    keptDays: YEAR_DAYS,
    mediaKinds: ['PHOTO', 'VIDEO'],
    maxVideoSeconds: 30,
    keepOriginals: false,
    removeBranding: false,
    summary: 'For most weddings. One payment, one event.',
    features: ['150 guests', 'Unlimited photos, in 50 GB of storage', 'Video clips up to 30 seconds', 'Photos stay online for 12 months'],
  },
  pro: {
    tier: 'pro',
    name: 'Weekend Estate',
    priceCents: 6900,
    maxGuests: null,
    maxMedia: null,
    maxStorageBytes: 150 * GB,
    maxGuestBytes: 10 * GB,
    keptDays: YEAR_DAYS,
    mediaKinds: ['PHOTO', 'VIDEO', 'AUDIO'],
    maxVideoSeconds: 60,
    keepOriginals: true,
    removeBranding: true,
    summary: 'For big guest lists, long weekends and keepsakes.',
    features: [
      'Unlimited guests',
      '150 GB of storage',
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

/** Moving up a pass costs the difference, not the full price. */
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
