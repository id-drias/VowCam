'use client';

import { useCallback, useEffect, useState, type RefObject } from 'react';

const FIRST_PICTURE_MS = 3000;

export type CameraProblem = 'denied' | 'busy' | 'unsupported';
export type CameraStatus = 'starting' | 'live' | CameraProblem;
export type Facing = 'environment' | 'user';

interface ZoomRange {
  min: number;
  max: number;
}

/** Torch and zoom are real in most phones but missing from the DOM typings. */
interface PhoneCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
  zoom?: ZoomRange;
}

interface Options {
  /** The element that shows the live picture. */
  video: RefObject<HTMLVideoElement | null>;
  active: boolean;
  facing: Facing;
  /** Video clips need sound and a lighter picture than stills. */
  forVideo: boolean;
}

export interface Camera {
  stream: MediaStream | null;
  status: CameraStatus;
  hasTorch: boolean;
  /** Hardware zoom, when the phone offers it. */
  zoomRange: ZoomRange | null;
  setTorch: (on: boolean) => Promise<void>;
  setHardwareZoom: (zoom: number) => void;
  restart: () => void;
}

export function useCamera({ video, active, facing, forVideo }: Options): Camera {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<CameraStatus>('starting');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [capabilities, setCapabilities] = useState<PhoneCapabilities>({});

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let opened: MediaStream | null = null;

    async function open() {
      setStatus('starting');
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('unsupported');
        return;
      }
      try {
        opened = await openStream(facing, forVideo);
      } catch (error) {
        if (!cancelled) setStatus(problemFrom(error));
        return;
      }
      if (cancelled) {
        stop(opened);
        return;
      }
      const track = opened.getVideoTracks()[0];
      setCapabilities((track?.getCapabilities?.() as PhoneCapabilities | undefined) ?? {});
      setStream(opened);
      // The system can take the camera away, for a phone call for example.
      track?.addEventListener('ended', () => !cancelled && setStatus('busy'));
    }
    void open();

    return () => {
      cancelled = true;
      stop(opened);
      setStream(null);
    };
  }, [active, facing, forVideo, attempt]);

  // iPhones end the stream while the page is in the background; pick it up again on return.
  useEffect(() => {
    if (!active) return;
    const revive = () => {
      const track = stream?.getVideoTracks()[0];
      if (document.visibilityState === 'visible' && track?.readyState === 'ended') setAttempt((count) => count + 1);
    };
    document.addEventListener('visibilitychange', revive);
    return () => document.removeEventListener('visibilitychange', revive);
  }, [active, stream]);

  // The camera only counts as live once there is a picture. Before that, a tap on the shutter would catch nothing.
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    show(element, stream);
    if (!stream) return;
    const goLive = () => setStatus('live');
    const events = ['loadeddata', 'playing'] as const;
    for (const name of events) element.addEventListener(name, goLive, { once: true });
    // Never keep guests waiting on an event some browser forgets to send.
    const timer = setTimeout(goLive, FIRST_PICTURE_MS);
    return () => {
      clearTimeout(timer);
      for (const name of events) element.removeEventListener(name, goLive);
    };
  }, [stream, video]);

  const applyAdvanced = useCallback(
    async (constraint: Record<string, unknown>) => {
      const track = stream?.getVideoTracks()[0];
      await track?.applyConstraints({ advanced: [constraint as MediaTrackConstraintSet] }).catch(() => {});
    },
    [stream],
  );

  return {
    stream,
    status,
    hasTorch: capabilities.torch === true,
    zoomRange: capabilities.zoom && capabilities.zoom.max > 1 ? capabilities.zoom : null,
    setTorch: useCallback((on: boolean) => applyAdvanced({ torch: on }), [applyAdvanced]),
    setHardwareZoom: useCallback((zoom: number) => void applyAdvanced({ zoom }), [applyAdvanced]),
    restart: useCallback(() => setAttempt((count) => count + 1), []),
  };
}

async function openStream(facing: Facing, forVideo: boolean): Promise<MediaStream> {
  const size = forVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : { width: { ideal: 2560 }, height: { ideal: 1920 } };
  const audio = forVideo ? { echoCancellation: true, noiseSuppression: false } : false;
  try {
    return await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, ...size }, audio });
  } catch (error) {
    // Odd cameras that reject our wishes still get a chance with none.
    if (error instanceof DOMException && error.name === 'OverconstrainedError') {
      return navigator.mediaDevices.getUserMedia({ video: true, audio: forVideo });
    }
    throw error;
  }
}

function problemFrom(error: unknown): CameraProblem {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy';
  return 'unsupported';
}

function stop(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

function show(element: HTMLVideoElement, stream: MediaStream | null): void {
  element.srcObject = stream;
  if (stream) void element.play().catch(() => {});
}
