/**
 * Camera-roll files often carry the exact spot they were taken, which for guests
 * can mean their home. These functions blank the location in place, leaving the
 * picture, its size and every other detail untouched.
 */

export interface ScrubResult {
  /** When the picture was taken, if the file says so. */
  takenAt: Date | null;
  removedLocation: boolean;
}

const TAG_DATE_TIME = 0x0132;
const TAG_EXIF_IFD = 0x8769;
const TAG_GPS_IFD = 0x8825;
const TAG_DATE_TIME_ORIGINAL = 0x9003;
const TAG_OFFSET_ORIGINAL = 0x9011;
const TYPE_BYTES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

/** Edits `bytes` directly. Anything unexpected in the file is left alone. */
export function scrubJpeg(bytes: Uint8Array): ScrubResult {
  const result: ScrubResult = { takenAt: null, removedLocation: false };
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return result;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1]!;
    if (marker === 0xda || marker === 0xd9) break;
    const length = view.getUint16(offset + 2);
    const start = offset + 4;
    const end = Math.min(offset + 2 + length, bytes.length);
    if (marker === 0xe1) {
      const header = ascii(bytes, start, Math.min(start + 29, end));
      if (header.startsWith('Exif\0\0')) scrubTiff(view, start + 6, end, result);
      else if (header.startsWith('http://ns.adobe.com/xap/')) scrubXmp(bytes, start, end, result);
    }
    offset = end;
  }
  return result;
}

/** Where the camera's notes begin inside HEIC, AVIF and WebP files, for both byte orders. */
const TIFF_STARTS = [
  [0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00],
  [0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08],
];
const XMP_START = [...'<x:xmpmeta'].map((char) => char.charCodeAt(0));
const XMP_LIMIT = 64 * 1024;

/**
 * Newer photo formats wrap the same notes in containers of their own. Rather
 * than read each container, this looks for the notes themselves.
 */
export function scrubContainer(bytes: Uint8Array): ScrubResult {
  const result: ScrubResult = { takenAt: null, removedLocation: false };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (const start of TIFF_STARTS) {
    for (let at = findBytes(bytes, start, 0); at >= 0; at = findBytes(bytes, start, at + 1)) {
      const found: ScrubResult = { takenAt: null, removedLocation: false };
      scrubTiff(view, at, bytes.length, found);
      result.takenAt ??= found.takenAt;
      result.removedLocation ||= found.removedLocation;
    }
  }
  const xmp = findBytes(bytes, XMP_START, 0);
  if (xmp >= 0) scrubXmp(bytes, xmp, Math.min(xmp + XMP_LIMIT, bytes.length), result);
  return result;
}

function findBytes(bytes: Uint8Array, pattern: number[], from: number): number {
  for (let at = bytes.indexOf(pattern[0]!, from); at >= 0; at = bytes.indexOf(pattern[0]!, at + 1)) {
    if (pattern.every((byte, i) => bytes[at + i] === byte)) return at;
  }
  return -1;
}

function scrubTiff(view: DataView, base: number, end: number, result: ScrubResult): void {
  if (base + 8 > end) return;
  const little = view.getUint16(base) === 0x4949;
  const u16 = (at: number) => view.getUint16(at, little);
  const u32 = (at: number) => view.getUint32(at, little);

  const entries = (ifd: number) => {
    const start = base + ifd;
    if (ifd === 0 || start + 2 > end) return [];
    const count = u16(start);
    return Array.from({ length: count }, (_, i) => start + 2 + i * 12).filter((at) => at + 12 <= end);
  };
  const valueAt = (entry: number) => {
    const bytes = (TYPE_BYTES[u16(entry + 2)] ?? 1) * u32(entry + 4);
    return { at: bytes > 4 ? base + u32(entry + 8) : entry + 8, bytes };
  };
  const text = (entry: number) => {
    const { at, bytes } = valueAt(entry);
    return at + bytes <= end ? ascii(new Uint8Array(view.buffer, view.byteOffset), at, at + bytes).replace(/\0+$/, '') : '';
  };

  let date = '';
  let zone = '';
  for (const entry of entries(u32(base + 4))) {
    const tag = u16(entry);
    if (tag === TAG_DATE_TIME) date ||= text(entry);
    if (tag === TAG_EXIF_IFD) {
      for (const inner of entries(u32(entry + 8))) {
        if (u16(inner) === TAG_DATE_TIME_ORIGINAL) date = text(inner) || date;
        if (u16(inner) === TAG_OFFSET_ORIGINAL) zone = text(inner);
      }
    }
    if (tag === TAG_GPS_IFD) {
      const gps = entries(u32(entry + 8));
      for (const inner of gps) {
        const { at, bytes } = valueAt(inner);
        for (let i = 0; i < bytes && at + i < end; i++) view.setUint8(at + i, 0);
      }
      for (const inner of gps) for (let i = 0; i < 12; i++) view.setUint8(inner + i, 0);
      if (gps.length > 0) {
        view.setUint16(base + u32(entry + 8), 0, little);
        result.removedLocation = true;
      }
    }
  }
  result.takenAt = parseExifDate(date, zone);
}

/** "2027:06:12 18:45:10", on the camera's clock unless the file names an offset. */
function parseExifDate(date: string, zone: string): Date | null {
  const match = date.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  if (!match || match[1] === '0000') return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}`;
  const value = new Date(/^[+-]\d{2}:\d{2}$/.test(zone) ? iso + zone : iso);
  return Number.isNaN(value.getTime()) ? null : value;
}

function scrubXmp(bytes: Uint8Array, start: number, end: number, result: ScrubResult): void {
  const xml = ascii(bytes, start, end);
  for (const match of xml.matchAll(/exif:GPS\w+(?:="([^"]*)"|>([^<]*)<)/g)) {
    const value = match[1] ?? match[2] ?? '';
    if (!value) continue;
    const at = start + match.index + match[0].indexOf(value, match[0].search(/[=>]/));
    bytes.fill(0x20, at, at + value.length);
    result.removedLocation = true;
  }
}

/** MP4 and MOV files store the place as text like "+36.7525+003.0420/" inside the "moov" box. */
export function scrubVideo(bytes: Uint8Array): ScrubResult {
  const result: ScrubResult = { takenAt: null, removedLocation: false };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  while (offset + 8 <= bytes.length) {
    let size = view.getUint32(offset);
    const type = ascii(bytes, offset + 4, offset + 8);
    if (size === 1 && offset + 16 <= bytes.length) size = Number(view.getBigUint64(offset + 8));
    if (size === 0) size = bytes.length - offset;
    if (size < 8) break;
    if (type === 'moov') {
      const end = Math.min(offset + size, bytes.length);
      const text = ascii(bytes, offset, end);
      for (const match of text.matchAll(/[+-]\d{2}\.\d{2,}[+-]\d{3}\.\d{2,}(?:[+-]\d+(?:\.\d+)?)?\//g)) {
        for (let i = 0; i < match[0].length; i++) {
          const at = offset + match.index + i;
          if (bytes[at]! >= 0x30 && bytes[at]! <= 0x39) bytes[at] = 0x30;
        }
        result.removedLocation = true;
      }
    }
    offset += size;
  }
  return result;
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  let text = '';
  for (let at = start; at < end; at += 8192) {
    text += String.fromCharCode(...bytes.subarray(at, Math.min(at + 8192, end)));
  }
  return text;
}
