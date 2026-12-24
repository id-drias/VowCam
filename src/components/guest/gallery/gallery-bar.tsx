'use client';

import clsx from 'clsx';
import { Camera } from 'lucide-react';
import { useGuestContext } from '../context';

interface GalleryBarProps {
  joined: boolean;
  onCamera: () => void;
  tone: 'amber' | 'white';
}

/** Whose party it is, and the way back to the camera. Stays put while the photos scroll. */
export function GalleryBar({ joined, onCamera, tone }: GalleryBarProps) {
  const { guest, t } = useGuestContext();
  const { event } = guest;
  // While the photos develop, the page is about the countdown, which has a heading of its own.
  const Title = tone === 'white' ? 'h1' : 'p';
  return (
    <header
      className={clsx(
        'sticky top-0 z-20 border-b-2 border-ink pt-[env(safe-area-inset-top)]',
        tone === 'amber' ? 'bg-amber' : 'bg-white',
      )}
    >
      <div className="flex items-center justify-between gap-4 px-5 py-2.5">
        <Title className="min-w-0 truncate font-display text-lg" dir="auto">
          {event.title}
        </Title>
        {event.isActive && !guest.isBlocked && (
          <button
            type="button"
            onClick={onCamera}
            aria-label={joined ? t.backToCamera : t.joinIn}
            className="flex min-h-11 flex-none items-center gap-2 rounded-card border-2 border-ink px-3.5 font-semibold"
            style={{ background: 'var(--sleeve)', color: 'var(--print)' }}
          >
            <Camera size={20} aria-hidden="true" />
            {t.camera}
          </button>
        )}
      </div>
    </header>
  );
}
