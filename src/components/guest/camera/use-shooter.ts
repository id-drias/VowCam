'use client';

import { useCallback, useState, type RefObject } from 'react';
import { playShutter, playWind, vibrateShutter } from '@/client/audio/sounds';
import { visibleCrop, type Crop } from '@/client/camera/geometry';
import type { Camera, Facing } from '@/client/camera/use-camera';
import type { Recording } from '@/client/camera/use-recorder';
import { stampText } from '@/client/film/date-stamp';
import { developShot, pageCanvas } from '@/client/film/film-lab';
import type { RawShot } from '@/client/film/process-shot';
import { FileProblem, prepareFile, previewVideo } from '@/client/image/prepare-file';
import { baseMimeType, isTooLong } from '@/lib/media-rules';
import { useGuestContext } from '../context';

/** Long enough for the wheel to turn, short enough not to miss the next kiss. */
const WIND_MS = 620;
const TORCH_WARM_UP_MS = 380;
const SCREEN_FLASH_MS = 170;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface ShooterOptions {
  camera: Camera;
  video: RefObject<HTMLVideoElement | null>;
  finder: RefObject<HTMLDivElement | null>;
  facing: Facing;
  digitalZoom: number;
  flash: boolean;
  sound: boolean;
}

/** Everything that puts a picture on the roll: the shutter, the phone's own camera, the camera roll and clips. */
export function useShooter({ camera, video: videoRef, finder, facing, digitalZoom, flash, sound }: ShooterOptions) {
  const { guest, t } = useGuestContext();
  const { event, add, finish } = guest;
  const [busy, setBusy] = useState(false);
  const [screenFlash, setScreenFlash] = useState(false);
  /** Counts shutter presses; drives the blink and the wheel. */
  const [presses, setPresses] = useState(0);
  /** Shots taken but not yet written to the phone, so the counter moves with the shutter. */
  const [inHand, setInHand] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const left = guest.left === null ? null : Math.max(0, guest.left - inHand);

  /** Shows the shot as taken until the phone has it stored, and gives it back if that fails. */
  const keep = useCallback(
    async (store: (stored: () => void) => Promise<void>) => {
      let holding = true;
      const stored = () => {
        if (holding) setInHand((count) => count - 1);
        holding = false;
      };
      setInHand((count) => count + 1);
      try {
        await store(stored);
      } catch (error) {
        console.error('[camera]', error);
        const full = error instanceof DOMException && error.name === 'QuotaExceededError';
        if (holding) setNotice(full ? t.storageFull : t.captureFailed);
      } finally {
        stored();
      }
    },
    [t],
  );

  /** Raw frame to the phone first, then the film look. If developing fails, the plain frame goes out instead. */
  const develop = useCallback(
    (source: ImageBitmap | HTMLCanvasElement, crop: Crop, capturedAt: Date) =>
      keep(async (stored) => {
        const options = {
          look: event.filmLook,
          stamp: event.dateStamp ? stampText(event.eventDate) : null,
          seed: Math.floor(Math.random() * 2 ** 31),
        };
        let raw: RawShot | null = null;
        let saved: Promise<string> | null = null;
        const print = await developShot({ source, crop, options }, (frame) => {
          raw = frame;
          saved = add({
            kind: 'PHOTO',
            source: 'camera',
            mimeType: 'image/jpeg',
            original: frame.bytes,
            thumbnail: null,
            film: { ...options, keepClean: event.keepOriginals },
            width: frame.width,
            height: frame.height,
            capturedAt,
          });
          void saved.then(stored, () => {});
        }).catch((error: unknown) => {
          if (!raw) throw error;
          console.error('[camera] sending the plain frame', error);
          return { image: (raw as RawShot).bytes, thumbnail: null };
        });
        const clientId = await saved!;
        await finish(clientId, print);
      }),
    [add, event.dateStamp, event.eventDate, event.filmLook, event.keepOriginals, finish, keep],
  );

  async function takePhoto() {
    const video = videoRef.current;
    const frame = finder.current;
    if (busy || left === 0 || !video?.videoWidth || !frame || camera.status !== 'live') return;
    setBusy(true);
    const torch = flash && camera.hasTorch;
    try {
      if (torch) {
        await camera.setTorch(true);
        await wait(TORCH_WARM_UP_MS);
      } else if (flash && facing === 'user') {
        // No lamp next to the selfie camera, so the whole screen goes white.
        setScreenFlash(true);
        await wait(SCREEN_FLASH_MS);
      }
      const size = { width: video.videoWidth, height: video.videoHeight };
      const crop = visibleCrop(size, frame.clientWidth / frame.clientHeight, digitalZoom);
      const capturedAt = new Date();
      const source = await grabFrame(video);

      setPresses((count) => count + 1);
      vibrateShutter();
      if (sound) {
        playShutter();
        playWind();
      }
      void develop(source, crop, capturedAt);
    } catch (error) {
      console.error('[camera]', error);
      setNotice(t.captureFailed);
    } finally {
      if (torch) void camera.setTorch(false);
      setScreenFlash(false);
      await wait(WIND_MS);
      setBusy(false);
    }
  }

  /** The way in for browsers that will not open a live viewfinder: the phone's own camera app. */
  async function fromPhoneCamera(file: File | undefined) {
    if (!file || left === 0) return;
    try {
      const source = await createImageBitmap(file, { imageOrientation: 'from-image' });
      setPresses((count) => count + 1);
      await develop(source, { x: 0, y: 0, width: source.width, height: source.height }, new Date());
    } catch {
      setNotice(t.captureFailed);
    }
  }

  async function fromRoll(chosen: File[]) {
    const allowed = left === null ? chosen : chosen.slice(0, left);
    for (const file of allowed) {
      try {
        const ready = await prepareFile(file);
        if (!event.kinds.includes(ready.kind)) throw new FileProblem('unsupported');
        if (isTooLong(ready.kind, ready.durationMs, event.maxVideoSeconds)) throw new FileProblem('too_long');
        await keep(async () => {
          await add({
            kind: ready.kind,
            source: 'upload',
            mimeType: ready.mimeType,
            original: ready.original,
            thumbnail: ready.thumbnail,
            width: ready.width,
            height: ready.height,
            durationMs: ready.durationMs,
            capturedAt: ready.takenAt ?? new Date(),
            filename: file.name,
          });
        });
      } catch (error) {
        const problem = error instanceof FileProblem ? error.problem : 'unsupported';
        if (problem === 'too_long') setNotice(t.clipTooLong(file.name, event.maxVideoSeconds));
        else setNotice(problem === 'too_big' ? t.fileTooBig(file.name) : t.fileNotSupported(file.name));
      }
    }
    if (allowed.length < chosen.length) setNotice(t.onlySome(allowed.length));
  }

  const keepClip = useCallback(
    ({ blob, mimeType, durationMs, startedAt }: Recording) => {
      void keep(async () => {
        const preview = await previewVideo(blob).catch(() => null);
        await add({
          kind: 'VIDEO',
          source: 'camera',
          mimeType: baseMimeType(mimeType),
          original: await blob.arrayBuffer(),
          thumbnail: preview?.thumbnail ?? null,
          width: preview?.width ?? null,
          height: preview?.height ?? null,
          durationMs,
          capturedAt: startedAt,
        });
        setPresses((count) => count + 1);
      });
    },
    [add, keep],
  );

  return { busy, screenFlash, presses, inHand, left, notice, setNotice, takePhoto, fromPhoneCamera, fromRoll, keepClip };
}

async function grabFrame(video: HTMLVideoElement): Promise<ImageBitmap | HTMLCanvasElement> {
  try {
    return await createImageBitmap(video);
  } catch {
    const canvas = pageCanvas(video.videoWidth, video.videoHeight);
    canvas.getContext('2d')!.drawImage(video, 0, 0);
    return canvas;
  }
}
