import 'server-only';
import type { EventRow } from '@/server/db/schema';

/** Phones that were offline when the camera closed have this long to send what they already took. */
export const LATE_UPLOAD_DAYS = 14;
export const DAY_MS = 24 * 60 * 60 * 1000;

export function tookItInTime(event: Pick<EventRow, 'closedAt'>, capturedAt: Date): boolean {
  if (!event.closedAt) return false;
  const closed = event.closedAt.getTime();
  return capturedAt.getTime() <= closed && Date.now() <= closed + LATE_UPLOAD_DAYS * DAY_MS;
}
