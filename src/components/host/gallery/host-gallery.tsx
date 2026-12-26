'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { useCallback, useMemo, useState, useTransition } from 'react';
import { call } from '@/client/guest/api';
import { useAudioPlayer } from '@/client/gallery/use-audio';
import { useMediaPages } from '@/client/gallery/use-media-pages';
import { useSelection } from '@/client/gallery/use-selection';
import { LoadMore } from '@/components/media/load-more';
import { SaveButton } from '@/components/media/save-button';
import { Viewer } from '@/components/media/viewer';
import { Button, buttonClass } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { inputClass } from '@/components/ui/field';
import type { MediaKind } from '@/lib/media-rules';
import type { ReportReason } from '@/lib/reports';
import type { FirstHostPage, HostFilter, HostGalleryPage, HostMediaView } from '@/lib/media-view';
import { deleteMediaAction, flagMediaAction, keepReportedAction, setGuestBlockedAction } from '@/server/media/actions';
import type { MediaFlags } from '@/server/media/mutations';
import { HostTile } from './host-tile';

const FILTERS: { id: HostFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'To approve' },
  { id: 'approved', label: 'Approved' },
  { id: 'featured', label: 'Favourites' },
  { id: 'hidden', label: 'Hidden' },
  { id: 'reported', label: 'Reported' },
];
const KINDS: { value: MediaKind; label: string }[] = [
  { value: 'PHOTO', label: 'Photos' },
  { value: 'VIDEO', label: 'Videos' },
  { value: 'AUDIO', label: 'Voice notes' },
];
const EMPTY: Record<HostFilter, string> = {
  all: 'No photos yet. They show up here as soon as guests start shooting.',
  pending: 'Nothing is waiting for you.',
  approved: 'You have not approved anything yet.',
  featured: 'No favourites yet. Tap the star on a photo and it goes to the top of the gallery.',
  hidden: 'Nothing is hidden.',
  reported: 'Nothing is reported.',
};
const VIEWER_LABELS = {
  close: 'Close',
  next: 'Next',
  previous: 'Previous',
  cannotPlay: 'This browser cannot play this clip. Download it instead.',
  photos: 'Photos',
};

/** Whether a picture still belongs under a filter after a change. */
const belongs: Record<HostFilter, (item: HostMediaView) => boolean> = {
  all: (item) => !item.isHidden,
  pending: (item) => !item.isHidden && !item.isApproved,
  approved: (item) => !item.isHidden && item.isApproved,
  featured: (item) => !item.isHidden && item.isFeatured,
  // Blocked guests' pictures sit here without being hidden themselves.
  hidden: () => true,
  // Hiding, showing or keeping one answers the report.
  reported: (item) => item.reports.length > 0,
};

const isUrgent = (filter: HostFilter) => filter === 'pending' || filter === 'reported';

const REASONS: Record<ReportReason, string> = {
  me: 'Somebody in it does not want to be',
  illegal: 'Somebody says it is illegal or intimate',
  other: 'Somebody reported it',
};
const reported = (item: HostMediaView) => item.reports.map(({ reason, message }) => `${REASONS[reason]}${message ? `: “${message}”` : ''}`).join('. ');

/** A report may have hidden it already. "Hide" then says that it stays that way. */
const hidesNext = (item: HostMediaView) => item.reports.length > 0 || !item.isHidden;

const guestName = (name: string | null) => name ?? 'A guest';

interface HostGalleryProps {
  eventId: string;
  timezone: string;
  requireModeration: boolean;
  startWith?: HostFilter;
}

/** Every file from every guest, with what a host needs on the night: approve, hide, star, delete. */
export function HostGallery({ eventId, timezone, requireModeration, startWith = 'all' }: HostGalleryProps) {
  const [filter, setFilter] = useState<HostFilter>(startWith);
  const [kind, setKind] = useState<MediaKind | ''>('');
  const [guestId, setGuestId] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);

  const fetchFrom = useCallback(
    <Page extends HostGalleryPage>(cursor: string | null) => {
      const query = new URLSearchParams({ filter });
      if (kind) query.set('type', kind.toLowerCase());
      if (guestId) query.set('guest', guestId);
      if (cursor) query.set('cursor', cursor);
      return call<Page>(`/api/host/events/${eventId}/media?${query}`, { cache: 'no-store' }, {});
    },
    [eventId, filter, guestId, kind],
  );
  const fetchFirst = useCallback(() => fetchFrom<FirstHostPage>(null), [fetchFrom]);
  const pages = useMediaPages<HostMediaView, FirstHostPage>({ fetchPage: fetchFrom, fetchFirst, paused: openId !== null || isSaving });
  const { items, first, status } = pages;
  const player = useAudioPlayer();

  const selection = useSelection(useMemo(() => items.map((item) => item.id), [items]));
  const selected = items.filter((item) => selection.ids.has(item.id));
  const guest = first?.guests.find((entry) => entry.id === guestId);
  const counts = first?.counts;
  const viewable = items.filter((item) => item.kind !== 'AUDIO');

  /** Shows the result at once, then tells the server and checks what really happened. */
  function save(change: (items: HostMediaView[]) => HostMediaView[], action: () => Promise<void>) {
    setProblem(null);
    pages.edit(change);
    startSaving(async () => {
      try {
        await action();
      } catch {
        setProblem('That change was not saved. Check your connection and try again.');
      }
      await pages.refresh();
    });
  }

  function flag(targets: HostMediaView[], flags: MediaFlags) {
    const ids = targets.map((item) => item.id);
    const after = (item: HostMediaView) => ({ ...item, ...flags, reports: flags.isHidden === undefined ? item.reports : [] });
    moveViewerPast(ids, (item) => belongs[filter](after(item)));
    save(
      (current) => current.map((item) => (ids.includes(item.id) ? after(item) : item)).filter(belongs[filter]),
      () => flagMediaAction(eventId, ids, flags),
    );
    selection.clear();
  }

  /** Nothing wrong with these. One that only the report had hidden comes back. */
  function keep(targets: HostMediaView[]) {
    const ids = targets.map((item) => item.id);
    const after = (item: HostMediaView) => ({ ...item, reports: [] });
    moveViewerPast(ids, (item) => belongs[filter](after(item)));
    save(
      (current) => current.map((item) => (ids.includes(item.id) ? after(item) : item)).filter(belongs[filter]),
      () => keepReportedAction(eventId, ids),
    );
    selection.clear();
  }

  async function remove(targets: HostMediaView[]) {
    const ids = targets.map((item) => item.id);
    moveViewerPast(ids, () => false);
    save(
      (current) => current.filter((item) => !ids.includes(item.id)),
      () => deleteMediaAction(eventId, ids),
    );
    selection.clear();
  }

  /** When the open picture is about to leave the list, go on to its neighbour instead of closing. */
  function moveViewerPast(ids: string[], stays: (item: HostMediaView) => boolean) {
    const index = viewable.findIndex((item) => item.id === openId);
    const open = viewable[index];
    if (!open || !ids.includes(open.id) || stays(open)) return;
    setOpenId((viewable[index + 1] ?? viewable[index - 1])?.id ?? null);
  }

  const changeView = (change: () => void) => {
    selection.clear();
    change();
  };

  const time = new Intl.DateTimeFormat('en', { timeZone: timezone, weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const describe = (item: HostMediaView) => `${guestName(item.by)}, ${time.format(new Date(item.capturedAt))}`;

  return (
    <>
      <div className="z-20 -mx-5 border-b-2 border-ink bg-cream px-5 py-3 sm:sticky sm:top-0 sm:mx-0 sm:px-0">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="-mx-1 flex flex-wrap gap-1" role="group" aria-label="Status">
            {FILTERS.filter(({ id }) => {
              if (id === 'approved') return requireModeration || (counts?.pending ?? 0) > 0;
              return id !== 'reported' || filter === 'reported' || (counts?.reported ?? 0) > 0;
            }).map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                onClick={() => changeView(() => setFilter(id))}
                className={clsx('min-h-11 rounded-card px-3 font-semibold', filter === id ? 'bg-ink text-white' : 'hover:bg-tint')}
              >
                {label}{' '}
                {counts && (id === 'all' || counts[id] > 0) && (
                  <span
                    className={clsx(
                      'ms-1 tabular-nums',
                      isUrgent(id) && 'rounded-full bg-amber px-2 py-0.5 text-sm text-ink',
                      !isUrgent(id) && (filter === id ? 'font-normal text-tint-2' : 'font-normal text-ink-soft'),
                    )}
                  >
                    {counts[id]}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <select
              aria-label="Type"
              value={kind}
              onChange={(event) => changeView(() => setKind(event.target.value as MediaKind | ''))}
              className={clsx(inputClass, 'w-auto!')}
            >
              <option value="">Everything</option>
              {KINDS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Guest"
              value={guestId}
              onChange={(event) => changeView(() => setGuestId(event.target.value))}
              className={clsx(inputClass, 'w-auto! max-w-56')}
            >
              <option value="">Every guest</option>
              {first?.guests.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {guestName(entry.name)} ({entry.items}){entry.isBlocked ? ', blocked' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {problem && (
        <p role="alert" className="mt-4 border-2 border-red bg-red-tint px-4 py-3 font-semibold text-red">
          {problem}
        </p>
      )}

      {guest && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 bg-tint px-5 py-3">
          <p>
            {guest.isBlocked
              ? `Uploads from ${guestName(guest.name)} are off, and their photos are hidden from guests.`
              : `${guestName(guest.name)} sent ${guest.items} ${guest.items === 1 ? 'file' : 'files'}.`}
          </p>
          {guest.isBlocked ? (
            <Button variant="outline" onClick={() => save((current) => current, () => setGuestBlockedAction(eventId, guest.id, false))}>
              Unblock
            </Button>
          ) : (
            <ConfirmButton
              variant="outline"
              action={async () => save((current) => (filter === 'hidden' ? current : []), () => setGuestBlockedAction(eventId, guest.id, true))}
              question={`Block ${guestName(guest.name)}?`}
              detail={<p>This phone cannot add anything else, and what it sent disappears from the gallery and the live screen. If they come back as somebody new, make a new guest code on the Overview page. You can undo this.</p>}
              confirmLabel="Block"
            >
              Block this guest
            </ConfirmButton>
          )}
        </div>
      )}

      {pages.fresh.length > 0 && (
        <div className="pointer-events-none sticky top-24 z-10 flex h-0 justify-center">
          <Button onClick={pages.showFresh} className="pointer-events-auto shadow-print">
            {pages.fresh.length} new
          </Button>
        </div>
      )}

      {status === 'loading' ? (
        <div className="mt-5 h-[60vh] animate-pulse bg-tint" />
      ) : status !== 'ready' ? (
        <div role="alert" className="mt-8">
          <p className="text-lg font-semibold">
            {pages.refusal === 'signed_out' ? 'You have been signed out.' : 'The photos did not load.'}
          </p>
          {pages.refusal === 'signed_out' ? (
            <a href={`/sign-in?next=/dashboard/events/${eventId}/gallery`} className={buttonClass('primary', 'md', 'mt-4')}>
              Sign in again
            </a>
          ) : (
            <Button className="mt-4" onClick={pages.retry}>
              Try again
            </Button>
          )}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-5 bg-tint px-6 py-14 text-center">
          <p className="mx-auto max-w-md text-lg font-semibold text-balance">
            {kind || guestId ? 'Nothing matches these filters.' : EMPTY[filter]}
          </p>
          {filter === 'all' && !kind && !guestId && (
            <Link href={`/dashboard/events/${eventId}/qr`} className={buttonClass('primary', 'md', 'mt-5')}>
              Print the signs
            </Link>
          )}
        </div>
      ) : (
        <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {items.map((item) => (
            <li key={item.id}>
              <HostTile
                item={item}
                name={guestName(item.by)}
                description={describe(item)}
                isSelected={selection.ids.has(item.id)}
                isSelecting={selected.length > 0}
                player={player}
                onOpen={() => setOpenId(item.id)}
                onToggle={(range) => selection.toggle(item.id, { range })}
                onFlag={(flags) => flag([item], flags)}
                onBroken={pages.renewLinks}
                reported={reported(item)}
                onKeep={() => keep([item])}
              />
            </li>
          ))}
        </ul>
      )}
      {status === 'ready' && pages.nextCursor && <LoadMore label="Show more" loading={pages.loadingMore} onLoad={pages.loadMore} />}

      {selected.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-ink bg-cream px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 sm:px-8" role="toolbar" aria-label="Selected files">
            <p className="me-2 min-w-24 font-semibold" aria-live="polite">
              {selected.length} selected
            </p>
            {selected.some((item) => item.reports.length > 0) && <Button onClick={() => keep(selected)}>Keep</Button>}
            {selected.some((item) => !item.isApproved) && (
              <Button onClick={() => flag(selected, { isApproved: true, isHidden: false })}>Approve</Button>
            )}
            <Button variant="outline" onClick={() => flag(selected, { isFeatured: !selected.every((item) => item.isFeatured) })}>
              {selected.every((item) => item.isFeatured) ? 'Remove star' : 'Star'}
            </Button>
            <Button variant="outline" onClick={() => flag(selected, { isHidden: filter !== 'hidden' })}>
              {filter === 'hidden' ? 'Show again' : 'Hide'}
            </Button>
            <DeleteButton count={selected.length} onDelete={() => remove(selected)} />
            <span className="grow" />
            <Button variant="quiet" onClick={selection.selectAll}>
              Select all {items.length}
            </Button>
            <Button variant="quiet" onClick={selection.clear}>
              Clear
            </Button>
          </div>
        </div>
      )}

      {openId && viewable.some((item) => item.id === openId) && (
        <Viewer
          items={viewable}
          openId={openId}
          onMove={setOpenId}
          onClose={() => setOpenId(null)}
          onNearEnd={pages.loadMore}
          describe={(item) => (item.reports.length > 0 ? `${reported(item)}. ${describe(item)}` : describe(item))}
          labels={VIEWER_LABELS}
          onKey={(key, item) => {
            if (key === 'a' && !item.isApproved) flag([item], { isApproved: true });
            if (key === 's') flag([item], { isFeatured: !item.isFeatured });
            if (key === 'k' && item.reports.length > 0) keep([item]);
            if (key === 'h') flag([item], { isHidden: hidesNext(item) });
          }}
          actions={(item) => (
            <>
              {item.reports.length > 0 && (
                <ViewerButton shortcut="K" onClick={() => keep([item])} isMain>
                  Keep
                </ViewerButton>
              )}
              {!item.isApproved && (
                <ViewerButton shortcut="A" onClick={() => flag([item], { isApproved: true, isHidden: false })} isMain>
                  Approve
                </ViewerButton>
              )}
              <ViewerButton shortcut="S" onClick={() => flag([item], { isFeatured: !item.isFeatured })}>
                {item.isFeatured ? 'Remove star' : 'Star'}
              </ViewerButton>
              <ViewerButton shortcut="H" onClick={() => flag([item], { isHidden: hidesNext(item) })}>
                {hidesNext(item) ? 'Hide' : 'Show again'}
              </ViewerButton>
              <DeleteButton count={1} onDelete={() => remove([item])} />
              <SaveButton item={item} label="Download" readyLabel="Ready. Tap to save" />
            </>
          )}
        />
      )}
    </>
  );
}

function DeleteButton({ count, onDelete }: { count: number; onDelete: () => Promise<void> }) {
  return (
    <ConfirmButton
      variant="danger"
      action={onDelete}
      question={count === 1 ? 'Delete this file for good?' : `Delete ${count} files for good?`}
      detail={<p>The original goes too, and nobody can bring it back. If you only want it out of sight, hide it instead.</p>}
      confirmLabel="Delete for good"
    >
      Delete
    </ConfirmButton>
  );
}

interface ViewerButtonProps {
  shortcut: string;
  onClick: () => void;
  isMain?: boolean;
  children: string;
}

function ViewerButton({ shortcut, onClick, isMain = false, children }: ViewerButtonProps) {
  return (
    <Button variant={isMain ? 'amber' : 'outline'} onClick={onClick} aria-keyshortcuts={shortcut}>
      {children}
      <kbd aria-hidden="true" className="hidden rounded-print border border-current px-1.5 font-sans text-xs opacity-70 pointer-fine:inline">
        {shortcut}
      </kbd>
    </Button>
  );
}
