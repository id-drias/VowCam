import type { EventRow } from '@/server/db/schema';
import { PLANS } from './plans';

const DAY_MS = 24 * 60 * 60_000;

/** Hosts hear about it this long before their photos go. Never less, whatever happened to the pass or the date. */
export const NOTICE_DAYS = 14;

type Kept = Pick<EventRow, 'eventDate' | 'createdAt' | 'revealAt' | 'tier'>;

/**
 * When the time an event is kept is over. It starts after the day itself, or when the event was made or its photos
 * develop, if that is later. The clean-up works out the same in SQL, in server/events/retention.ts.
 */
export function keptUntil({ eventDate, createdAt, revealAt, tier }: Kept): Date {
  const start = Math.max(Date.parse(`${eventDate}T00:00:00Z`) + DAY_MS, createdAt.getTime(), revealAt?.getTime() ?? 0);
  return new Date(start + PLANS[tier].keptDays * DAY_MS);
}

/** The day it really goes, for somebody who is told now. */
export const goesOn = (event: Kept, now: Date): Date => new Date(Math.max(keptUntil(event).getTime(), now.getTime() + NOTICE_DAYS * DAY_MS));
