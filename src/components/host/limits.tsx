import Link from 'next/link';
import { formatBytes } from '@/lib/bytes';
import { limitsNear, type Limit } from '@/lib/limits';
import { gigabytes, isUpgrade, PLANS } from '@/lib/plans';
import type { EventRow } from '@/server/db/schema';

/** Quiet until there is something to do about it. */
export function Limits({ event }: { event: EventRow }) {
  const limits = limitsNear(event);
  if (limits.length === 0) {
    return (
      <p className="mt-3 text-sm text-ink-soft">
        {formatBytes(event.storageBytes)} of {gigabytes(PLANS[event.tier].maxStorageBytes)} of storage used
      </p>
    );
  }
  const isFull = limits.some((limit) => limit.isFull);
  const needsPlace = limits.some(({ kind }) => kind === 'guests');
  const needsRoom = limits.some(({ kind }) => kind !== 'guests');
  const link = 'font-semibold underline underline-offset-2';
  const photos = (
    <Link href={`/dashboard/events/${event.id}/gallery`} className={link}>
      Photos
    </Link>
  );
  return (
    <div role="status" className="on-amber mt-5 bg-amber px-6 py-4">
      <p className="font-semibold">{isFull ? 'Your event is full.' : 'Your event is almost full.'}</p>
      <ul className="mt-1 space-y-1">
        {limits.map((limit) => (
          <li key={limit.kind}>{describe(limit)}</li>
        ))}
      </ul>
      <div className="mt-2 space-y-1">
        {isUpgrade(event.tier, 'pro') && (
          <p>
            <Link href={`/dashboard/events/${event.id}/pass`} className={link}>
              Choose a bigger pass
            </Link>
          </p>
        )}
        {needsPlace && <p>To free a place, delete everything one guest sent, or block a phone that should not be there, under {photos}.</p>}
        {needsRoom && <p>To make room, download the ZIP, then delete what you do not need under {photos}.</p>}
      </div>
    </div>
  );
}

function describe({ kind, used, max, isFull }: Limit): string {
  if (kind === 'storage') {
    return `${formatBytes(used)} of ${gigabytes(max)} of storage used.${isFull ? ' New photos wait on your guests’ phones until there is room.' : ''}`;
  }
  const count = `${Math.min(used, max)} of ${max} ${kind}.`;
  if (!isFull) return count;
  return kind === 'guests' ? `${count} Nobody new can add photos.` : `${count} New ones wait on your guests’ phones until there is room.`;
}
