'use client';

import clsx from 'clsx';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { MediaView } from '@/lib/media-view';

export interface ViewerLabels {
  photos: string;
  close: string;
  next: string;
  previous: string;
  cannotPlay: string;
}

interface ViewerProps<Item extends MediaView> {
  items: Item[];
  /** The picture on screen. */
  openId: string;
  onMove: (id: string) => void;
  onClose: () => void;
  /** Called close to the end of the list, to fetch the next page in time. */
  onNearEnd?: () => void;
  describe: (item: Item) => string;
  labels: ViewerLabels;
  actions: (item: Item) => ReactNode;
  /** Letter keys, for screens with their own shortcuts. */
  onKey?: (key: string, item: Item) => void;
}

const KEEP_LOADED = 1;
const NEAR_END = 6;

/**
 * Full-screen viewer. The slides sit side by side in an ordinary scroller that
 * snaps, so swiping, trackpads and pinch zoom are the browser's own.
 */
export function Viewer<Item extends MediaView>({ items, openId, onMove, onClose, onNearEnd, describe, labels, actions, onKey }: ViewerProps<Item>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const index = items.findIndex((item) => item.id === openId);
  const item = items[index];

  const scrollToIndex = useCallback((target: number, behavior: ScrollBehavior) => {
    const element = track.current;
    if (!element) return;
    const direction = getComputedStyle(element).direction === 'rtl' ? -1 : 1;
    element.scrollTo({ left: direction * target * element.clientWidth, behavior });
  }, []);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    element.showModal();
    // Focus the viewer itself rather than its first button, so the arrow keys work and no ring shows up uninvited.
    element.focus();
  }, []);

  // Follows the address: first opening, the back button, or a list that changed underneath.
  useLayoutEffect(() => {
    const element = track.current;
    if (!element || index < 0) return;
    const shown = Math.round(Math.abs(element.scrollLeft) / element.clientWidth);
    if (shown !== index) scrollToIndex(index, 'instant');
  }, [index, scrollToIndex]);

  useEffect(() => {
    const realign = () => scrollToIndex(index, 'instant');
    window.addEventListener('resize', realign);
    return () => window.removeEventListener('resize', realign);
  }, [index, scrollToIndex]);

  useEffect(() => {
    if (index >= items.length - NEAR_END) onNearEnd?.();
  }, [index, items.length, onNearEnd]);

  function step(by: 1 | -1) {
    const target = index + by;
    if (target < 0 || target >= items.length) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    scrollToIndex(target, calm ? 'instant' : 'smooth');
  }

  function onKeyDown(event: React.KeyboardEvent) {
    // A question on top of the viewer has its own keys.
    if ((event.target as Element).closest('dialog') !== dialog.current) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      if (item && !event.ctrlKey && !event.metaKey && !event.altKey) onKey?.(event.key.toLowerCase(), item);
      return;
    }
    event.preventDefault();
    const forward = getComputedStyle(event.currentTarget).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    step(event.key === forward ? 1 : -1);
  }

  if (!item) return null;
  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      aria-label={describe(item)}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={onKeyDown}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none flex-col bg-black text-white outline-none! open:flex backdrop:bg-black"
    >
      <div className="flex flex-none justify-end px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1">
        <button type="button" onClick={onClose} aria-label={labels.close} className="grid h-12 w-12 place-items-center rounded-full hover:bg-white/15">
          <X aria-hidden="true" />
        </button>
      </div>

      <div className="relative min-h-0 grow">
        <div
          ref={track}
          onScroll={(event) => {
            const { scrollLeft, clientWidth } = event.currentTarget;
            const position = Math.abs(scrollLeft) / clientWidth;
            const shown = Math.round(position);
            // Only once a picture is nearly in place, so a long smooth scroll does not rewrite the address at every step.
            if (Math.abs(position - shown) < 0.08 && shown !== index && items[shown]) onMove(items[shown].id);
          }}
          tabIndex={0}
          role="group"
          aria-label={labels.photos}
          className="flex h-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain -outline-offset-4! [scrollbar-width:none]"
        >
          {items.map((slide, position) => (
            <div key={slide.id} className="relative h-full w-full flex-none snap-center snap-always" inert={position !== index}>
              {Math.abs(position - index) <= KEEP_LOADED && (
                <Slide item={slide} isCurrent={position === index} description={describe(slide)} cannotPlay={labels.cannotPlay} />
              )}
            </div>
          ))}
        </div>
        <StepButton label={labels.previous} disabled={index === 0} onClick={() => step(-1)} className="start-3">
          <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
        </StepButton>
        <StepButton label={labels.next} disabled={index === items.length - 1} onClick={() => step(1)} className="end-3">
          <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
        </StepButton>
      </div>

      <div className="flex flex-none flex-wrap items-center justify-between gap-x-5 gap-y-2 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <p className="line-clamp-2 min-w-0 flex-1 basis-40 break-words" dir="auto" aria-live="polite">
          {describe(item)}
        </p>
        <div className="flex flex-wrap gap-2" key={item.id}>
          {actions(item)}
        </div>
      </div>
    </dialog>
  );
}

interface StepButtonProps {
  label: string;
  disabled: boolean;
  onClick: () => void;
  className: string;
  children: ReactNode;
}

/** For the mouse and the keyboard. On a phone people swipe. */
function StepButton({ label, disabled, onClick, className, children }: StepButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        'absolute top-1/2 h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-black/60 hover:bg-white/25 disabled:invisible',
        'hidden pointer-fine:grid',
        className,
      )}
    >
      {children}
    </button>
  );
}

function Slide({ item, isCurrent, description, cannotPlay }: { item: MediaView; isCurrent: boolean; description: string; cannotPlay: string }) {
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const fill = 'absolute inset-0 h-full w-full object-contain';

  if (item.kind === 'VIDEO') {
    if (broken) {
      return (
        <div className="absolute inset-0 grid place-items-center px-8 text-center">
          {item.thumbnailUrl && <img src={item.thumbnailUrl} alt="" className={clsx(fill, 'opacity-30')} />}
          <p className="relative max-w-xs text-lg font-semibold">{cannotPlay}</p>
        </div>
      );
    }
    return isCurrent ? (
      <video
        src={item.url}
        poster={item.thumbnailUrl ?? undefined}
        controls
        playsInline
        autoPlay
        aria-label={description}
        onError={() => setBroken(true)}
        className={fill}
      />
    ) : (
      item.thumbnailUrl && <img src={item.thumbnailUrl} alt="" className={fill} />
    );
  }

  // The small version is already on the phone, so there is something to look at while the original loads.
  return (
    <>
      {item.thumbnailUrl && !loaded && <img src={item.thumbnailUrl} alt="" className={fill} />}
      {!broken && (
        <img src={item.url} alt={description} onLoad={() => setLoaded(true)} onError={() => setBroken(true)} className={fill} />
      )}
    </>
  );
}
