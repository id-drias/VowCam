import type { EventRow } from '@/server/db/schema';
import { PLANS } from './plans';

export type LimitKind = 'guests' | 'photos' | 'storage';

export interface Limit {
  kind: LimitKind;
  used: number;
  max: number;
  isFull: boolean;
}

const NEAR = 0.8;
/** The last photo rarely fits exactly. */
const STORAGE_FULL = 0.99;

/** Limits of the pass that hosts should know about: nearly reached, or reached. The fullest comes first. */
export function limitsNear(event: Pick<EventRow, 'tier' | 'guestCount' | 'mediaCount' | 'storageBytes'>): Limit[] {
  const { maxGuests, maxMedia, maxStorageBytes } = PLANS[event.tier];
  const all: { kind: LimitKind; used: number; max: number | null }[] = [
    { kind: 'guests', used: event.guestCount, max: maxGuests },
    { kind: 'photos', used: event.mediaCount, max: maxMedia },
    { kind: 'storage', used: event.storageBytes, max: maxStorageBytes },
  ];
  return all
    .flatMap(({ kind, used, max }) => (max !== null && used / max >= NEAR ? [{ kind, used, max, isFull: used / max >= (kind === 'storage' ? STORAGE_FULL : 1) }] : []))
    .sort((a, b) => b.used / b.max - a.used / a.max);
}
