'use client';

import { Mic, Pause, Play, Square } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRecorder, type Recording } from '@/client/camera/use-recorder';
import { Button } from '@/components/ui/button';
import { baseMimeType, MAX_AUDIO_SECONDS } from '@/lib/media-rules';
import { useGuestContext } from './context';

const BARS = 36;

/** The audio guestbook: record, listen back, send. Nothing leaves the phone until they say so. */
export function VoiceNote() {
  const { guest, t } = useGuestContext();
  const [take, setTake] = useState<(Recording & { url: string }) | null>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const player = useRef<HTMLAudioElement>(null);
  const microphone = useRef<MediaStream | null>(null);

  const release = useCallback(() => {
    microphone.current?.getTracks().forEach((track) => track.stop());
    microphone.current = null;
  }, []);
  const recorder = useRecorder(
    'audio',
    MAX_AUDIO_SECONDS,
    useCallback(
      (recording: Recording) => {
        release();
        setTake({ ...recording, url: URL.createObjectURL(recording.blob) });
      },
      [release],
    ),
  );

  useEffect(() => release, [release]);
  useEffect(() => {
    const url = take?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [take]);

  async function record() {
    setMessage(null);
    setLevels([]);
    try {
      microphone.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setMessage(t.voiceDenied);
      return;
    }
    watchLevels(microphone.current, (level) => setLevels((current) => [...current.slice(1 - BARS), level]));
    recorder.start(microphone.current);
  }

  async function send() {
    if (!take) return;
    await guest.add({
      kind: 'AUDIO',
      source: 'camera',
      mimeType: baseMimeType(take.mimeType),
      original: await take.blob.arrayBuffer(),
      thumbnail: null,
      width: null,
      height: null,
      durationMs: take.durationMs,
      capturedAt: take.startedAt,
    });
    setTake(null);
    setMessage(t.noteSent);
  }

  return (
    <div className="finder flex flex-col justify-center gap-5 bg-ink px-7 py-6">
      <div>
        <p className="font-display text-2xl leading-tight text-balance">{t.voiceTitle}</p>
        <p className="mt-2 text-lg">{t.voiceText(MAX_AUDIO_SECONDS)}</p>
      </div>

      <div className="flex h-20 items-center gap-[3px]" aria-hidden="true">
        {Array.from({ length: BARS }, (_, i) => {
          const level = levels[levels.length - BARS + i] ?? 0;
          return <span key={i} className="grow rounded-full bg-amber" style={{ height: `${6 + level * 94}%` }} />;
        })}
      </div>

      {recorder.recording ? (
        <Button variant="amber" size="lg" onClick={recorder.stop}>
          <Square size={18} fill="currentColor" />
          {t.stopRecording}
          <span role="timer" className="tabular-nums">
            {Math.floor(recorder.elapsedMs / 1000)}
          </span>
        </Button>
      ) : take ? (
        <div className="flex flex-col gap-3">
          <audio ref={player} src={take.url} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
          <Button variant="amber" size="lg" onClick={() => void send()}>
            {t.sendNote}
          </Button>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="outline" onClick={() => (playing ? player.current?.pause() : void player.current?.play())}>
              {playing ? <Pause size={18} /> : <Play size={18} />}
              {playing ? t.pause : t.listen}
            </Button>
            <Button variant="outline" onClick={() => void record()}>
              {t.recordAgain}
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="amber" size="lg" onClick={() => void record()}>
          <Mic size={20} />
          {t.startRecording}
        </Button>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}

/** Feeds the bars while the microphone is open and stops by itself when it closes. */
function watchLevels(stream: MediaStream, onLevel: (level: number) => void): void {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Uint8Array(analyser.fftSize);
  const timer = setInterval(() => {
    if (stream.getAudioTracks().every((track) => track.readyState === 'ended')) {
      clearInterval(timer);
      void context.close();
      return;
    }
    analyser.getByteTimeDomainData(samples);
    const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample - 128)), 0) / 128;
    onLevel(Math.min(1, peak * 1.8));
  }, 90);
}
