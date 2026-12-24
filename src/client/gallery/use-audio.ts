'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface AudioPlayer {
  /** The note that is playing or paused part-way. */
  currentId: string | null;
  playing: boolean;
  /** 0 to 1. */
  progress: number;
  failedId: string | null;
  toggle: (id: string, url: string) => void;
}

/** One player for the whole page, so starting a voice note stops the one before it. */
export function useAudioPlayer(): AudioPlayer {
  const element = useRef<HTMLAudioElement | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failedId, setFailedId] = useState<string | null>(null);

  useEffect(() => () => element.current?.pause(), []);

  const toggle = useCallback(
    (id: string, url: string) => {
      if (!element.current) {
        const audio = new Audio();
        audio.addEventListener('play', () => setPlaying(true));
        audio.addEventListener('pause', () => setPlaying(false));
        audio.addEventListener('ended', () => setProgress(0));
        audio.addEventListener('timeupdate', () => setProgress(playedShare(audio)));
        element.current = audio;
      }
      const audio = element.current;
      if (id === currentId && !audio.paused) {
        audio.pause();
        return;
      }
      if (id !== currentId) {
        audio.src = url;
        setCurrentId(id);
        setProgress(0);
      }
      setFailedId(null);
      audio.play().catch((error: unknown) => {
        // "AbortError" only means another note was started first.
        if (!(error instanceof DOMException && error.name === 'AbortError')) setFailedId(id);
      });
    },
    [currentId],
  );

  return useMemo(() => ({ currentId, playing, progress, failedId, toggle }), [currentId, failedId, playing, progress, toggle]);
}

/** Recordings made in a browser often do not know their own length until the end. */
function playedShare({ currentTime, duration }: HTMLAudioElement): number {
  return Number.isFinite(duration) && duration > 0 ? currentTime / duration : 0;
}
