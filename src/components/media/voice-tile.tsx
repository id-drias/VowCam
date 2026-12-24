'use client';

import { Pause, Play } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { AudioPlayer } from '@/client/gallery/use-audio';
import type { MediaView } from '@/lib/media-view';

export interface VoiceLabels {
  listen: string;
  pause: string;
  cannotPlay: string;
}

interface VoiceTileProps {
  item: MediaView;
  name: string;
  player: AudioPlayer;
  labels: VoiceLabels;
  className?: string;
  style?: CSSProperties;
}

export function clockTime(milliseconds: number | null): string {
  const seconds = Math.max(0, Math.round((milliseconds ?? 0) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** A voice note in the album: who it is from, how long it lasts, and one big button. */
export function VoiceTile({ item, name, player, labels, className, style }: VoiceTileProps) {
  const isCurrent = player.currentId === item.id;
  const playing = isCurrent && player.playing;
  const progress = isCurrent ? player.progress : 0;
  const failed = player.failedId === item.id;

  if (failed) {
    return (
      <div className={className} style={style}>
        <a href={item.downloadUrl} className="flex h-full w-full items-center bg-blue p-3.5 text-sm leading-snug font-semibold text-white underline underline-offset-2">
          {labels.cannotPlay}
        </a>
      </div>
    );
  }
  return (
    <div className={className} style={style}>
      <button
        type="button"
        onClick={() => player.toggle(item.id, item.url)}
        className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-blue p-3.5 text-start text-white hover:bg-blue-dark"
      >
        <span className="sr-only">{playing ? labels.pause : labels.listen}</span>
        <span className="flex w-full items-center justify-between">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-white text-blue">
            {playing ? <Pause size={20} fill="currentColor" aria-hidden="true" /> : <Play size={20} fill="currentColor" aria-hidden="true" className="ms-0.5" />}
          </span>
          <span className="font-semibold tabular-nums">{clockTime(item.durationMs)}</span>
        </span>
        <span className="line-clamp-2 font-display leading-tight break-words" dir="auto">
          {name}
        </span>
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1.5 bg-blue-dark">
          <span className="block h-full bg-white" style={{ width: `${progress * 100}%` }} />
        </span>
      </button>
    </div>
  );
}
