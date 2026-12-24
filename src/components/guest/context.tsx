'use client';

import { createContext, use, type ReactNode } from 'react';
import type { Guest } from '@/client/guest/use-guest';
import type { GuestStrings } from '@/i18n/guest';
import type { Locale } from '@/i18n/locales';

export interface GuestContextValue {
  guest: Guest;
  t: GuestStrings;
  locale: Locale;
  formatTag: string;
  /** Server time when the page was made. */
  serverTime: string;
}

const GuestContext = createContext<GuestContextValue | null>(null);

export function GuestProvider({ value, children }: { value: GuestContextValue; children: ReactNode }) {
  return <GuestContext value={value}>{children}</GuestContext>;
}

export function useGuestContext(): GuestContextValue {
  const value = use(GuestContext);
  if (!value) throw new Error('useGuestContext needs a GuestProvider above it');
  return value;
}
