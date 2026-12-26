export type MediaKind = 'PHOTO' | 'VIDEO' | 'AUDIO';
export type MediaSource = 'camera' | 'upload';

const MB = 1024 * 1024;

export const MAX_BYTES: Record<MediaKind, number> = {
  PHOTO: 40 * MB,
  VIDEO: 250 * MB,
  AUDIO: 20 * MB,
};

export const MAX_THUMBNAIL_BYTES = 1 * MB;
/** The browser shrinks cover photos first, and some hosts cut requests off at 4.5 MB. */
export const MAX_COVER_BYTES = 4 * MB;
export const MAX_AUDIO_SECONDS = 90;

/** Recorders stop a moment late, and a "30 second" clip is often 30.4. */
const CLIP_SLACK_MS = 2_000;

/** Longer than the event takes. `maxVideoSeconds` comes from its pass. */
export function isTooLong(kind: MediaKind, durationMs: number | null | undefined, maxVideoSeconds: number): boolean {
  if (kind === 'PHOTO' || !durationMs) return false;
  return durationMs > (kind === 'AUDIO' ? MAX_AUDIO_SECONDS : maxVideoSeconds) * 1000 + CLIP_SLACK_MS;
}

/** Accepted types and the file extension each is stored under. */
const EXTENSIONS: Record<MediaKind, Record<string, string>> = {
  PHOTO: {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/avif': 'avif',
    'image/heic': 'heic',
    'image/heif': 'heif',
  },
  VIDEO: {
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
  },
  AUDIO: {
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/aac': 'aac',
    'audio/mpeg': 'mp3',
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
  },
};

/** Recorders report types like `video/webm;codecs=vp9,opus`; storage wants the bare type. */
export function baseMimeType(mimeType: string): string {
  return (mimeType.split(';')[0] ?? '').trim().toLowerCase();
}

export function extensionFor(kind: MediaKind, mimeType: string): string | null {
  return EXTENSIONS[kind][baseMimeType(mimeType)] ?? null;
}

export function kindOf(mimeType: string): MediaKind | null {
  const base = baseMimeType(mimeType);
  for (const kind of ['PHOTO', 'VIDEO', 'AUDIO'] as const) {
    if (base in EXTENSIONS[kind]) return kind;
  }
  return null;
}

const CONTENT_TYPES = Object.fromEntries(
  Object.entries(EXTENSIONS.AUDIO)
    .concat(Object.entries(EXTENSIONS.VIDEO), Object.entries(EXTENSIONS.PHOTO))
    .map(([mime, extension]) => [extension, mime]),
) as Record<string, string>;

/**
 * Compares the first bytes of a stored file with the type the client claimed, so
 * nobody can park an HTML page or a script in the bucket under a .jpg name.
 */
export function matchesSignature(bytes: Uint8Array, mimeType: string): boolean {
  const base = baseMimeType(mimeType);
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

  switch (base) {
    case 'image/jpeg':
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/png':
      return bytes[0] === 0x89 && ascii(1, 4) === 'PNG';
    case 'image/webp':
      return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
    case 'image/avif':
    case 'image/heic':
    case 'image/heif':
    case 'video/mp4':
    case 'video/quicktime':
    case 'audio/mp4':
    case 'audio/x-m4a':
      // ISO base media: a size field, then "ftyp" (older .mov files may open with moov, mdat, wide or free).
      return ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(ascii(4, 8));
    case 'video/webm':
    case 'audio/webm':
      return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
    case 'audio/ogg':
      return ascii(0, 4) === 'OggS';
    case 'audio/wav':
      return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE';
    case 'audio/mpeg':
      return ascii(0, 3) === 'ID3' || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0);
    case 'audio/aac':
      return (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xf0) === 0xf0) || ascii(0, 4) === 'ADIF';
    default:
      return false;
  }
}

export function contentTypeForKey(key: string): string {
  const extension = key.slice(key.lastIndexOf('.') + 1).toLowerCase();
  return CONTENT_TYPES[extension] ?? 'application/octet-stream';
}
