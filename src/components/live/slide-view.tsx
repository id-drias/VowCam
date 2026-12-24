'use client';

import clsx from 'clsx';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ratioOf, type Slide } from '@/client/live/playlist';
import type { MediaView } from '@/lib/media-view';

interface SlideViewProps {
  slide: Slide;
  role: 'leaving' | 'showing' | 'waiting';
  paused: boolean;
  /** Every picture on the slide has loaded, or will not. */
  onReady: (slideId: string) => void;
  onVideoEnd: () => void;
}

/** One slide: a picture as large as the screen allows, or two portraits side by side (one above the other on an upright screen). */
export function SlideView({ slide, role, paused, onReady, onVideoEnd }: SlideViewProps) {
  const { items } = slide;
  const [settled, setSettled] = useState(0);
  const allSettled = settled >= items.length;

  useEffect(() => {
    if (allSettled) onReady(slide.id);
  }, [allSettled, onReady, slide.id]);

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
}

function Picture({ item, showing, paused, develops, order, onSettled, onVideoEnd }: PictureProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (showing && !paused) void element.play().catch(() => {});
    else element.pause();
  }, [paused, showing]);

  if (item.kind === 'VIDEO' && !broken) {
    return (
      // Silent: the DJ is louder anyway, and browsers only start muted videos by themselves.
      <video
        ref={video}
        src={item.url}
        poster={item.thumbnailUrl ?? undefined}
        muted
        playsInline
        preload="auto"
        onLoadedData={onSettled}
        onEnded={onVideoEnd}
        onError={() => {
          setBroken(true);
          onVideoEnd();
        }}
        className="h-full w-full object-cover"
      />
    );
  }
  return (
    <div className={clsx('h-full w-full', develops && 'develop')} style={{ '--order': order * 4 } as CSSProperties}>
      <img
        src={broken ? (item.thumbnailUrl ?? item.url) : item.url}
        alt=""
        onLoad={onSettled}
        // Some browsers cannot show HEIC. The small version is always a JPEG.
        onError={() => (broken ? onSettled() : setBroken(true))}
        className="h-full w-full object-cover"
      />
    </div>
  );
}
