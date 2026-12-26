import { pageCanvas } from '@/client/film/film-lab';
import { encode, shrink } from '@/client/film/process-shot';
import { readDuration } from '@/lib/media-duration';
import { baseMimeType, kindOf, MAX_BYTES, type MediaKind } from '@/lib/media-rules';
import { scrubContainer, scrubJpeg, scrubVideo } from './metadata';

export interface PreparedFile {
  kind: MediaKind;
  mimeType: string;
  original: ArrayBuffer;
  thumbnail: ArrayBuffer | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  takenAt: Date | null;
}

export class FileProblem extends Error {
  constructor(readonly problem: 'unsupported' | 'too_big' | 'too_long') {
    super(problem);
  }
}

/** Reads a camera-roll file, blanks its location, and makes a small preview if the browser can open it. */
export async function prepareFile(file: File): Promise<PreparedFile> {
  const kind = kindOf(file.type || guessType(file.name));
  if (!kind || kind === 'AUDIO') throw new FileProblem('unsupported');
  if (file.size > MAX_BYTES[kind]) throw new FileProblem('too_big');

  const mimeType = baseMimeType(file.type || guessType(file.name));
  const original = await file.arrayBuffer();
  const bytes = new Uint8Array(original);
  const scrub = kind === 'VIDEO' ? scrubVideo : mimeType === 'image/jpeg' ? scrubJpeg : scrubContainer;
  const { takenAt } = scrub(bytes);
  const preview = await (kind === 'VIDEO' ? previewVideo(file) : previewImage(file)).catch(() => null);

  return {
    kind,
    mimeType,
    original,
    thumbnail: preview?.thumbnail ?? null,
    width: preview?.width ?? null,
    height: preview?.height ?? null,
    durationMs: kind === 'VIDEO' ? await clipLength(bytes, mimeType, preview) : null,
    takenAt: takenAt ?? (file.lastModified ? new Date(file.lastModified) : null),
  };
}

/** The file's own word comes first, as on the server. The player's helps with files that do not say. */
async function clipLength(bytes: Uint8Array, mimeType: string, preview: Preview | null): Promise<number | null> {
  const read = async (start: number, length: number) => bytes.subarray(start, start + length);
  return (await readDuration(read, bytes.length, mimeType)) ?? preview?.durationMs ?? null;
}

function guessType(name: string): string {
  const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const types: Record<string, string> = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
    mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  };
  return types[extension] ?? '';
}

interface Preview {
  thumbnail: ArrayBuffer;
  width: number;
  height: number;
  durationMs: number | null;
}

async function previewImage(file: Blob): Promise<Preview> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const { width, height } = bitmap;
    return { thumbnail: await encode(shrink(bitmap, width, height, pageCanvas), 0.76), width, height, durationMs: null };
  } finally {
    bitmap.close();
  }
}

/** Grabs a frame a moment in, since many clips start on black. */
export async function previewVideo(file: Blob): Promise<Preview> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    await once(video, 'loadeddata', () => (video.src = url));
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    await once(video, 'seeked', () => (video.currentTime = Math.min(0.5, duration / 2)));
    const { videoWidth: width, videoHeight: height } = video;
    return {
      thumbnail: await encode(shrink(video, width, height, pageCanvas), 0.76),
      width,
      height,
      durationMs: duration ? Math.round(duration * 1000) : null,
    };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

function once(video: HTMLVideoElement, event: string, start: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error(`no ${event}`)), 8000);
    const finish = (error?: Error) => {
      clearTimeout(timer);
      video.removeEventListener(event, succeed);
      video.removeEventListener('error', fail);
      if (error) reject(error);
      else resolve();
    };
    const succeed = () => finish();
    const fail = () => finish(new Error('unreadable video'));
    video.addEventListener(event, succeed);
    video.addEventListener('error', fail);
    start();
  });
}
