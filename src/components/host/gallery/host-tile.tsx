'use client';

import clsx from 'clsx';
import { Play, Star } from 'lucide-react';
import type { AudioPlayer } from '@/client/gallery/use-audio';
import { clockTime, VoiceTile } from '@/components/media/voice-tile';
import { Tick } from '@/components/ui/tick';
import type { HostMediaView } from '@/lib/media-view';
import type { MediaFlags } from '@/server/media/mutations';

const VOICE_LABELS = { listen: 'Listen', pause: 'Pause', cannotPlay: 'This browser cannot play it. Download it instead.' };

interface HostTileProps {
  item: HostMediaView;
  name: string;
  /** Who and when, for screen readers. */
  description: string;
  isSelected: boolean;
  /** Once something is ticked, tapping a picture ticks it too instead of opening it. */
  isSelecting: boolean;
  player: AudioPlayer;
  onOpen: () => void;
  onToggle: (range: boolean) => void;
  onFlag: (flags: MediaFlags) => void;
  onBroken: () => void;
  /** Why it was reported, or empty. */
  reported: string;
  onKeep: () => void;
}

export function HostTile({ item, name, description, isSelected, isSelecting, player, onOpen, onToggle, onFlag, onBroken, reported, onKeep }: HostTileProps) {
  const needsReview = !item.isApproved && !item.isHidden;
  return (
    <div>
      <div
        className={clsx(
          'relative aspect-[3/4] overflow-hidden rounded-print',
          item.kind === 'AUDIO' ? 'bg-blue' : 'bg-tint-2',
          isSelected && 'outline-4 -outline-offset-4 outline-amber',
          item.isHidden && 'opacity-60 grayscale',
        )}
      >
        {item.kind === 'AUDIO' ? (
          <VoiceTile item={item} name={name} player={player} labels={VOICE_LABELS} className="h-full pt-11 [&>*]:rounded-none" />
        ) : (
          <button
            type="button"
            onClick={(event) => (isSelecting || event.shiftKey ? onToggle(event.shiftKey) : onOpen())}
            onMouseDown={(event) => event.shiftKey && event.preventDefault()}
            aria-label={isSelecting ? `Select: ${description}` : `Open: ${description}`}
            className="block h-full w-full -outline-offset-4!"
          >
            <img src={item.thumbnailUrl ?? item.url} alt="" loading="lazy" decoding="async" onError={onBroken} className="h-full w-full object-cover" />
          </button>
        )}
        {item.kind === 'VIDEO' && (
          <span className="pointer-events-none absolute start-2 bottom-2 flex items-center gap-1.5 rounded-card bg-ink/85 px-2 py-1 text-sm font-semibold text-white tabular-nums">
            <Play size={13} fill="currentColor" aria-hidden="true" />
            {clockTime(item.durationMs)}
          </span>
        )}

        <button
          type="button"
          role="checkbox"
          aria-checked={isSelected}
          aria-label={`Select: ${description}`}
          onClick={(event) => onToggle(event.shiftKey)}
          // Shift-click means "everything up to here", not "select the text in between".
          onMouseDown={(event) => event.shiftKey && event.preventDefault()}
          className="absolute start-0 top-0 grid h-11 w-11 place-items-center text-ink -outline-offset-4!"
        >
          <Tick />
        </button>
        <button
          type="button"
          aria-pressed={item.isFeatured}
          aria-label={`Star: ${description}`}
          onClick={() => onFlag({ isFeatured: !item.isFeatured })}
          className="absolute end-0 top-0 grid h-11 w-11 place-items-center -outline-offset-4!"
        >
          <span className={clsx('grid h-8 w-8 place-items-center rounded-full', item.isFeatured ? 'bg-amber text-ink' : 'bg-ink/70 text-white')}>
            <Star size={17} fill={item.isFeatured ? 'currentColor' : 'none'} aria-hidden="true" />
          </span>
        </button>
      </div>

      {reported && (
        <div className="mt-2">
          <p className="text-sm font-semibold text-red">{reported}</p>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <button type="button" onClick={onKeep} className="min-h-11 rounded-card border-2 border-ink font-semibold hover:bg-tint">
              Keep
            </button>
            <button type="button" onClick={() => onFlag({ isHidden: true })} className="min-h-11 rounded-card border-2 border-ink font-semibold hover:bg-tint">
              Hide
            </button>
          </div>
        </div>
      )}
      {needsReview && !reported ? (
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <button type="button" onClick={() => onFlag({ isApproved: true })} className="min-h-11 rounded-card bg-amber font-semibold on-amber hover:bg-amber-dark">
            Approve
          </button>
          <button type="button" onClick={() => onFlag({ isHidden: true })} className="min-h-11 rounded-card border-2 border-ink font-semibold hover:bg-tint">
            Hide
          </button>
        </div>
      ) : null}
      <p className="mt-1.5 truncate text-sm">
        <bdi className="font-semibold">{name}</bdi>
      </p>
    </div>
  );
}
