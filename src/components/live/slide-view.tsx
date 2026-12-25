'use client';

import clsx from 'clsx';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ratioOf, type Slide } from '@/client/live/playlist';
import type { MediaView } from '@/lib/media-view';

interface SlideViewProps {
  slide: Slide;
  role: 'leaving' | 'showing' | 'waiting';
  paused: boolean;
  /** Every picture on the slide has loaded, or will not. */
  onReady: (slideId: string) => void;
  onVideoEnd: () => void;
  /** The clip cannot be played, so its still picture takes its place. */
  isUnplayable: boolean;
  onUnplayable: (slideId: string) => void;
}

/** A clip that makes no headway for this long is not going to. */
const STUCK_MS = 8_000;

/** One slide: a picture as large as the screen allows, or two portraits side by side (one above the other on an upright screen). */
export function SlideView({ slide, role, paused, isUnplayable, onReady, onVideoEnd, onUnplayable }: SlideViewProps) {
  const { items } = slide;
  const [settled, setSettled] = useState(0);
  const allSettled = settled >= items.length;

  useEffect(() => {
    if (allSettled) onReady(slide.id);
  }, [allSettled, onReady, slide.id]);

  const giveUp = useCallback(() => onUnplayable(slide.id), [onUnplayable, slide.id]);

  const layout = {
    '--beside': items.reduce((sum, item) => sum + ratioOf(item), 0).toFixed(4),
    '--stacked': items.reduce((sum, item) => sum + 1 / ratioOf(item), 0).toFixed(4),
    '--gaps': items.length - 1,
  } as CSSProperties;
  return (
    <div
      className={clsx(
        'absolute inset-0 flex items-center justify-center transition-opacity duration-900 ease-in-out',
        role === 'showing' ? 'opacity-100' : 'opacity-0',
      )}
      aria-hidden={role !== 'showing'}
    >
      <div className="slide-pictures" style={layout}>
        {items.map((item, index) => (
          <figure key={item.id} className="relative overflow-hidden" style={{ aspectRatio: ratioOf(item) }}>
            <Picture
              item={item}
              showing={role === 'showing'}
              paused={paused}
              // Pictures taken a moment ago develop in front of the whole room.
              develops={slide.isNew && role === 'showing'}
              order={index}
              onSettled={() => setSettled((count) => count + 1)}
              onVideoEnd={onVideoEnd}
              playable={!isUnplayable}
              onUnplayable={giveUp}
            />
            {item.by && (
              <figcaption className="absolute start-[1.6vh] bottom-[1.6vh] rounded-print bg-ink/85 px-[1.4vh] py-[0.7vh] text-[2.4vh] leading-tight font-semibold">
                <bdi>{item.by}</bdi>
              </figcaption>
            )}
          </figure>
        ))}
      </div>
    </div>
  );
}

interface PictureProps {
  item: MediaView;
  showing: boolean;
  paused: boolean;
  develops: boolean;
  order: number;
  onSettled: () => void;
  onVideoEnd: () => void;
  playable: boolean;
  onUnplayable: () => void;
}

function Picture({ item, showing, paused, develops, order, onSettled, onVideoEnd, playable, onUnplayable }: PictureProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const playsClip = item.kind === 'VIDEO' && playable;
  const { url } = item;

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (!showing || paused) {
      element.pause();
      return;
    }
    void element.play().catch(() => {});
    // Some clips neither fail nor play: no headway counts as cannot be played.
    let timer: ReturnType<typeof setTimeout>;
    const expectHeadway = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        // Browsers pause clips in a tab nobody can see. That says nothing about the clip.
        if (document.hidden) expectHeadway();
        else if (!element.ended) onUnplayable();
      }, STUCK_MS);
    };
    expectHeadway();
    element.addEventListener('timeupdate', expectHeadway);
    return () => {
      clearTimeout(timer);
      element.removeEventListener('timeupdate', expectHeadway);
    };
  }, [onUnplayable, paused, showing]);

  if (playsClip) {
    return (
      // Silent: the DJ is louder anyway, and browsers only start muted videos by themselves.
      <video
        ref={video}
        src={url}
        poster={item.thumbnailUrl ?? undefined}
        muted
        playsInline
        preload="auto"
        onLoadedData={(event) => {
          // Sound without a picture: the browser lacks the format of the picture.
          if (event.currentTarget.videoWidth === 0) onUnplayable();
          else onSettled();
        }}
        onEnded={onVideoEnd}
        onError={onUnplayable}
        className="h-full w-full object-cover"
      />
    );
  }
  const useSmall = item.kind === 'VIDEO' || imageFailed;
  return (
    <div className={clsx('h-full w-full', develops && 'develop')} style={{ '--order': order * 4 } as CSSProperties}>
      <img
        src={useSmall ? (item.thumbnailUrl ?? url) : url}
        alt=""
        onLoad={onSettled}
        // Some browsers cannot show HEIC. The small version is always a JPEG.
        onError={() => (useSmall ? onSettled() : setImageFailed(true))}
        className="h-full w-full object-cover"
      />
    </div>
  );
}
