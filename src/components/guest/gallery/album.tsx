'use client';

import clsx from 'clsx';
import { Play } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { layoutMasonry } from '@/client/gallery/masonry';
import { useAudioPlayer } from '@/client/gallery/use-audio';
import { useGallery } from '@/client/gallery/use-gallery';
import { useElementWidth } from '@/client/use-element-width';
import { goToHash, useHash } from '@/client/use-hash';
import { LoadMore } from '@/components/media/load-more';
import { SaveButton } from '@/components/media/save-button';
import { Viewer } from '@/components/media/viewer';
import { clockTime, VoiceTile } from '@/components/media/voice-tile';
import { Button } from '@/components/ui/button';
import { BRAND } from '@/lib/brand';
import type { MediaKind } from '@/lib/media-rules';
import type { MediaView } from '@/lib/media-view';
import { formatEventDate } from '@/lib/time';
import { useGuestContext } from '../context';
import { QueueStatus } from '../queue-status';
import { InviteButton } from './developing';
import { GalleryBar } from './gallery-bar';
import { ReportButton } from './report-button';

const NONE: MediaView[] = [];
const VOICE_RATIO = 1.3;
const ratioOf = (item: MediaView) => (item.kind === 'AUDIO' ? VOICE_RATIO : (item.width ?? 3) / (item.height ?? 4));

interface AlbumProps {
  joined: boolean;
  onCamera: () => void;
  onLocked: () => void;
  /** Right after the reveal: pictures start as negatives and develop in front of you. */
  developing: boolean;
}

export function Album({ joined, onCamera, onLocked, developing }: AlbumProps) {
  const { guest, t, formatTag } = useGuestContext();
  const { event } = guest;
  const [filter, setFilter] = useState<MediaKind | null>(null);
  const filters: { kind: MediaKind | null; label: string }[] = [
    { kind: null, label: t.filterAll },
    { kind: 'PHOTO', label: t.filterPhotos },
    ...(event.kinds.includes('VIDEO') ? [{ kind: 'VIDEO' as const, label: t.filterVideos }] : []),
    ...(event.kinds.includes('AUDIO') ? [{ kind: 'AUDIO' as const, label: t.filterAudio }] : []),
  ];

  return (
    <main className={clsx('min-h-dvh bg-white pb-[max(2rem,env(safe-area-inset-bottom))]', developing && 'develop-page')}>
      <GalleryBar joined={joined} onCamera={onCamera} tone="white" />
      <div className="px-3 pt-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-2 pb-4 sm:px-0">
          <p className="text-ink-soft">{formatEventDate(event.eventDate, formatTag)}</p>
          {filters.length > 2 && (
            <div className="-mx-1 flex flex-wrap gap-1" role="group" aria-label={t.photos}>
              {filters.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={filter === option.kind}
                  onClick={() => setFilter(option.kind)}
                  className={clsx('min-h-11 rounded-card px-3 font-semibold', filter === option.kind ? 'bg-ink text-white' : 'hover:bg-tint')}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <Pictures key={filter ?? 'all'} kind={filter} onLocked={onLocked} onCamera={onCamera} developing={developing} />
      </div>
      <footer className="mx-auto mt-12 flex max-w-lg flex-col items-center gap-5 px-5 text-center">
        <QueueStatus />
        <InviteButton />
        {event.showBranding && (
          <p className="text-sm text-ink-soft">
            {t.madeWith(BRAND.name)}.{' '}
            <Link href="/" prefetch={false} className="font-semibold text-blue underline underline-offset-2">
              {t.makeYourOwn}
            </Link>
          </p>
        )}
      </footer>
    </main>
  );
}

interface PicturesProps {
  kind: MediaKind | null;
  onLocked: () => void;
  onCamera: () => void;
  developing: boolean;
}

function Pictures({ kind, onLocked, onCamera, developing }: PicturesProps) {
  const { guest, t, formatTag } = useGuestContext();
  const { event, session, accessKey } = guest;
  const [, openId] = useHash().split('/');
  const gallery = useGallery({
    slug: event.slug,
    token: session?.token,
    key: accessKey,
    kind,
    paused: Boolean(openId),
    sentCount: guest.sentCount,
  });
  const player = useAudioPlayer();
  const { items, first, fresh, status } = gallery;
  const favourites = first?.favourites ?? NONE;
  const isLocked = gallery.refusal === 'locked';

  useEffect(() => {
    if (isLocked) onLocked();
  }, [isLocked, onLocked]);

  // Looking again takes this phone to the code screen if the hosts changed the code.
  const isShutOut = gallery.refusal === 'code_required' || gallery.refusal === 'blocked';
  const { refresh } = guest;
  useEffect(() => {
    if (isShutOut) void refresh();
  }, [isShutOut, refresh]);

  const name = (item: MediaView) => item.by ?? t.aGuest;
  const describe = useCallback(
    (item: MediaView) => {
      const when = new Intl.DateTimeFormat(formatTag, { timeZone: event.timezone, weekday: 'short', hour: 'numeric', minute: '2-digit' });
      return t.photoTaken(item.by ?? t.aGuest, when.format(new Date(item.capturedAt)));
    },
    [event.timezone, formatTag, t],
  );

  const inAlbum = useMemo(() => items.filter((item) => item.kind !== 'AUDIO'), [items]);
  // A favourite from early in the evening may not be in the loaded part of the album yet.
  const viewable = openId && !inAlbum.some((item) => item.id === openId) ? favourites : inAlbum;
  const isOpen = viewable.some((item) => item.id === openId);

  // A picture that vanished while it was open must not leave its address behind: the album waits while one is open.
  useEffect(() => {
    if (status === 'ready' && openId && !isOpen) goToHash('photos', { replace: true });
  }, [status, openId, isOpen]);

  /** The album only asks about its newest page, so an older picture that a report has hidden is taken out here. */
  function afterReport(id: string, hidden: boolean) {
    if (hidden) {
      if (openId === id) closePicture();
      gallery.edit((current) => current.filter((item) => item.id !== id));
    }
    void gallery.refresh();
  }

  if (status === 'loading' || isLocked) return <div className="h-[60dvh] animate-pulse bg-tint" />;
  if (status !== 'ready') {
    return (
      <div role="alert" className="px-2 py-10">
        <p className="text-lg font-semibold">{t.galleryError}</p>
        <Button className="mt-4" onClick={gallery.retry}>
          {t.tryAgain}
        </Button>
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="bg-tint px-6 py-14 text-center">
        <p className="font-display text-2xl">{t.emptyTitle}</p>
        <p className="mt-2">{event.requireModeration ? t.emptyApproval : t.emptyText}</p>
        {event.isActive && (
          <Button className="mt-5" onClick={onCamera}>
            {t.openCamera}
          </Button>
        )}
      </div>
    );
  }

  return (
    <>
      {fresh.length > 0 && (
        <div className="pointer-events-none sticky top-20 z-10 flex h-0 justify-center">
          <Button onClick={gallery.showFresh} className="pointer-events-auto shadow-print">
            {t.newPhotos(fresh.length)}
          </Button>
        </div>
      )}

      {favourites.length > 0 && (
        <section className="mb-7">
          <h2 className="px-2 font-display text-xl sm:px-0">{t.favourites}</h2>
          <ul className="-mx-3 mt-3 flex snap-x gap-1.5 overflow-x-auto px-3 pb-1 sm:-mx-5 sm:px-5">
            {favourites.map((item, index) => (
              <li key={item.id} className="h-64 flex-none snap-center sm:h-80" style={{ aspectRatio: Math.min(1.6, ratioOf(item)) }}>
                <Tile item={item} label={describe(item)} onBroken={gallery.renewLinks} order={developing ? index : null} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <Masonry items={items}>
        {(item, index, style) =>
          item.kind === 'AUDIO' ? (
            <div key={item.id} className="absolute" style={style}>
              <VoiceTile item={item} name={name(item)} player={player} labels={t} className="h-full" />
              <ReportButton mediaId={item.id} onReported={(hidden) => afterReport(item.id, hidden)} className="absolute end-0 bottom-1.5 grid h-11 w-11 place-items-center text-white" />
            </div>
          ) : (
            <div key={item.id} className="absolute" style={style}>
              <Tile item={item} label={describe(item)} onBroken={gallery.renewLinks} order={developing ? index : null} />
            </div>
          )
        }
      </Masonry>

      {gallery.nextCursor && <LoadMore label={t.loadMore} loading={gallery.loadingMore} onLoad={gallery.loadMore} />}

      {openId && isOpen && (
        <Viewer
          items={viewable}
          openId={openId}
          onMove={(id) => goToHash(`photos/${id}`, { replace: true })}
          onClose={closePicture}
          onNearEnd={gallery.loadMore}
          describe={describe}
          labels={t}
          actions={(item) => (
            <>
              <ReportButton mediaId={item.id} onReported={(hidden) => afterReport(item.id, hidden)} />
              <SaveButton item={item} label={t.save} readyLabel={t.saveReady} />
            </>
          )}
        />
      )}
    </>
  );
}

function openPicture(id: string) {
  goToHash(`photos/${id}`);
  history.replaceState({ opened: true }, '');
}

/** Takes the step back that opening added. Someone who landed here from a link has nowhere to go back to. */
function closePicture() {
  if ((history.state as { opened?: boolean } | null)?.opened) history.back();
  else goToHash('photos', { replace: true });
}

interface MasonryProps {
  items: MediaView[];
  children: (item: MediaView, index: number, style: CSSProperties) => ReactNode;
}

function Masonry({ items, children }: MasonryProps) {
  const container = useRef<HTMLDivElement>(null);
  const width = useElementWidth(container);
  const { boxes, height } = useMemo(() => layoutMasonry(items.map(ratioOf), width), [items, width]);
  return (
    <div ref={container} className="relative" style={{ height }}>
      {width > 0 &&
        items.map((item, index) => {
          const box = boxes[index]!;
          return children(item, index, { insetInlineStart: box.x, top: box.y, width: box.width, height: box.height });
        })}
    </div>
  );
}

const DEVELOP_FIRST = 24;

function Tile({ item, label, onBroken, order }: { item: MediaView; label: string; onBroken: () => void; order: number | null }) {
  const develops = order !== null && order < DEVELOP_FIRST;
  return (
    <button
      type="button"
      onClick={() => openPicture(item.id)}
      className={clsx('group relative block h-full w-full overflow-hidden rounded-print bg-tint-2 focus-visible:z-10', develops && 'develop')}
      style={develops ? ({ '--order': order } as CSSProperties) : undefined}
    >
      <span className="sr-only">{label}</span>
      <img
        src={item.thumbnailUrl ?? item.url}
        alt=""
        loading="lazy"
        decoding="async"
        onError={onBroken}
        className="h-full w-full object-cover transition-transform duration-300 ease-snap group-hover:scale-[1.03]"
      />
      {item.kind === 'VIDEO' && (
        <span className="absolute start-2 bottom-2 flex items-center gap-1.5 rounded-card bg-ink/85 px-2 py-1 text-sm font-semibold text-white tabular-nums">
          <Play size={13} fill="currentColor" aria-hidden="true" />
          {clockTime(item.durationMs)}
        </span>
      )}
    </button>
  );
}
