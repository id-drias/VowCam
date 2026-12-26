import { baseMimeType } from './media-rules';

/** Reads part of a file, from memory on the phone and from storage on the server. */
export type ReadBytes = (start: number, length: number) => Promise<Uint8Array>;

/** The notes that hold the length are far smaller than this. */
const WINDOW = 64 * 1024;
/** Real files have a handful of boxes before the one that matters. Made-up ones must not keep us busy. */
const MAX_BOXES = 32;

const ISO_TYPES = new Set(['video/mp4', 'video/quicktime', 'audio/mp4', 'audio/x-m4a']);
const WEBM_TYPES = new Set(['video/webm', 'audio/webm']);

/**
 * How long a clip or voice note plays, in milliseconds, as the file itself says. Null when it does not say: browsers
 * that record as they go often leave it out.
 */
export async function readDuration(read: ReadBytes, size: number, mimeType: string): Promise<number | null> {
  const type = baseMimeType(mimeType);
  const part = async (start: number, length: number) => {
    const bytes = await read(start, Math.min(length, size - start));
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  };
  const seconds = ISO_TYPES.has(type) ? await isoSeconds(part, size) : WEBM_TYPES.has(type) ? webmSeconds(await part(0, WINDOW)) : null;
  return seconds !== null && Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : null;
}

type Part = (start: number, length: number) => Promise<DataView>;

interface Box {
  type: string;
  /** Where its contents start, counted from the start of the box. */
  body: number;
  /** Zero means "until the end". */
  length: number;
}

function readBox(view: DataView, at: number): Box | null {
  if (at + 8 > view.byteLength) return null;
  const length = view.getUint32(at);
  const type = String.fromCharCode(view.getUint8(at + 4), view.getUint8(at + 5), view.getUint8(at + 6), view.getUint8(at + 7));
  if (length !== 1) return length === 0 || length >= 8 ? { type, body: 8, length } : null;
  if (at + 16 > view.byteLength) return null;
  const long = Number(view.getBigUint64(at + 8));
  return long >= 16 ? { type, body: 16, length: long } : null;
}

/** MP4 and MOV are boxes in a row. "moov" holds the length, and may come after all of the picture data. */
async function isoSeconds(part: Part, size: number): Promise<number | null> {
  for (let at = 0, boxes = 0; at + 8 <= size && boxes < MAX_BOXES; boxes++) {
    const box = readBox(await part(at, 16), 0);
    if (!box) return null;
    if (box.type === 'moov') return moovSeconds(await part(at, Math.min(box.length || WINDOW, WINDOW)), box.body);
    if (box.length === 0) return null;
    at += box.length;
  }
  return null;
}

function moovSeconds(moov: DataView, body: number): number | null {
  let timescale = 0;
  let longest = 0;
  const walk = (from: number, to: number) => {
    for (let at = from; at < to; ) {
      const box = readBox(moov, at);
      if (!box) return;
      const inside = at + box.body;
      const end = box.length === 0 ? to : Math.min(at + box.length, to);
      if (box.type === 'mvhd' && inside + 32 <= moov.byteLength) {
        const isLong = moov.getUint8(inside) === 1;
        timescale = moov.getUint32(inside + (isLong ? 20 : 12));
        longest = Math.max(longest, isLong ? unsigned64(moov, inside + 24) : unsigned32(moov, inside + 16));
      }
      // Files written in fragments keep the whole length here.
      if (box.type === 'mvex') walk(inside, end);
      if (box.type === 'mehd' && inside + 8 <= moov.byteLength) {
        const isLong = moov.getUint8(inside) === 1;
        if (!isLong) longest = Math.max(longest, unsigned32(moov, inside + 4));
        else if (inside + 12 <= moov.byteLength) longest = Math.max(longest, unsigned64(moov, inside + 4));
      }
      at = Math.max(end, at + 8);
    }
  };
  walk(body, moov.byteLength);
  return timescale > 0 && longest > 0 ? longest / timescale : null;
}

/** All ones means "unknown". */
const unsigned32 = (view: DataView, at: number) => (view.getUint32(at) === 0xffffffff ? 0 : view.getUint32(at));
const unsigned64 = (view: DataView, at: number) => (view.getUint32(at) === 0xffffffff ? 0 : Number(view.getBigUint64(at)));

const SEGMENT = 0x18538067;
const INFO = 0x1549a966;
const TIMECODE_SCALE = 0x2ad7b1;
const DURATION = 0x4489;

/** WebM is a tree of numbered elements. The length sits in "Info", near the start, if it is there at all. */
function webmSeconds(view: DataView): number | null {
  let nanoseconds = 1_000_000;
  let duration = 0;
  for (let at = 0; at < view.byteLength; ) {
    const id = readVint(view, at, true);
    const size = id && readVint(view, at + id.width, false);
    if (!id || !size) break;
    const body = at + id.width + size.width;
    if (id.value === SEGMENT || id.value === INFO) {
      at = body;
      continue;
    }
    const end = body + size.value;
    if (end > view.byteLength) break;
    if (id.value === TIMECODE_SCALE) {
      nanoseconds = 0;
      for (let i = body; i < end; i++) nanoseconds = nanoseconds * 256 + view.getUint8(i);
    }
    if (id.value === DURATION) duration = size.value === 8 ? view.getFloat64(body) : size.value === 4 ? view.getFloat32(body) : 0;
    at = end;
  }
  return duration > 0 ? (duration * nanoseconds) / 1e9 : null;
}

/** The number of leading zeros in the first byte says how many bytes follow. Ids keep that marker, sizes drop it. */
function readVint(view: DataView, at: number, keepMarker: boolean): { value: number; width: number } | null {
  if (at >= view.byteLength) return null;
  const first = view.getUint8(at);
  const width = Math.clz32(first) - 23;
  if (width > 8 || at + width > view.byteLength) return null;
  let value = keepMarker ? first : first & (0xff >> width);
  for (let i = 1; i < width; i++) value = value * 256 + view.getUint8(at + i);
  return { value, width };
}
