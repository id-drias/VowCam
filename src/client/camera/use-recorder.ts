'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** MP4 first: every phone can play it back, including the couple's. */
const VIDEO_TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const AUDIO_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];

export interface Recording {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  startedAt: Date;
}

export interface Recorder {
  recording: boolean;
  elapsedMs: number;
  start: (stream: MediaStream) => void;
  stop: () => void;
}

export function canRecord(kind: 'video' | 'audio'): boolean {
  return typeof MediaRecorder !== 'undefined' && pickType(kind) !== undefined;
}

function pickType(kind: 'video' | 'audio'): string | undefined {
  return (kind === 'video' ? VIDEO_TYPES : AUDIO_TYPES).find((type) => MediaRecorder.isTypeSupported(type));
}

/** Records until stopped or until the limit, then hands over one finished clip. */
export function useRecorder(kind: 'video' | 'audio', maxSeconds: number, onDone: (recording: Recording) => void): Recorder {
  const recorder = useRef<MediaRecorder | null>(null);
  /** The encoder may need seconds to finish after this. They are not part of the clip. */
  const stoppedAt = useRef<number | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  const stop = useCallback(() => {
    if (recorder.current?.state !== 'recording') return;
    stoppedAt.current = performance.now();
    recorder.current.stop();
  }, []);

  useEffect(() => {
    if (startedAt === null) return;
    const timer = setInterval(() => {
      const elapsed = performance.now() - startedAt;
      setElapsedMs(elapsed);
      if (elapsed >= maxSeconds * 1000) stop();
    }, 100);
    return () => clearInterval(timer);
  }, [maxSeconds, startedAt, stop]);

  // Leaving the screen ends the recording rather than losing it.
  useEffect(() => stop, [stop]);

  const start = useCallback(
    (stream: MediaStream) => {
      const type = pickType(kind);
      const next = new MediaRecorder(stream, {
        mimeType: type,
        ...(kind === 'video' ? { videoBitsPerSecond: 3_500_000 } : {}),
        audioBitsPerSecond: 96_000,
      });
      const chunks: Blob[] = [];
      const began = performance.now();
      const startedOn = new Date();
      next.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
        // Browsers slow timers down in a page nobody is looking at, but not these, which come every second.
        if (performance.now() - began >= maxSeconds * 1000) stop();
      };
      next.onstop = () => {
        // A phone that sleeps in the middle stops the recording but not the clock, so the clock is capped.
        recorder.current = null;
        setStartedAt(null);
        setElapsedMs(0);
        const mimeType = next.mimeType || type || `${kind}/mp4`;
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size > 0) onDone({ blob, mimeType, durationMs: Math.round(Math.min((stoppedAt.current ?? performance.now()) - began, maxSeconds * 1000)), startedAt: startedOn });
      };
      recorder.current = next;
      stoppedAt.current = null;
      next.start(1000);
      setStartedAt(began);
    },
    [kind, maxSeconds, onDone, stop],
  );

  return { recording: startedAt !== null, elapsedMs, start, stop };
}
