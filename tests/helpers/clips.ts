/** Clips made by hand: only the parts that say how long they play, in the ways phones and browsers write them. */

const u32 = (value: number) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
};
const u64 = (value: number) => {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64BE(BigInt(value));
  return bytes;
};
const box = (type: string, ...content: Buffer[]) => {
  const body = Buffer.concat(content);
  return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]);
};

interface Mp4Options {
  /** Phones put the notes after the picture data, websites before it. */
  notes?: 'first' | 'last';
  /** Browsers that record in fragments write the length somewhere else, or nowhere. */
  fragments?: 'with length' | 'without length';
  long?: boolean;
  pictureBytes?: number;
}

export function mp4(seconds: number, { notes = 'last', fragments, long = false, pictureBytes = 5000 }: Mp4Options = {}): Buffer {
  const units = seconds * 600;
  const inHeader = fragments ? 0 : units;
  const header = long
    ? box('mvhd', u32(0x01000000), u64(0), u64(0), u32(600), u64(inHeader), Buffer.alloc(80))
    : box('mvhd', u32(0), u32(0), u32(0), u32(600), u32(inHeader), Buffer.alloc(80));
  const extra = fragments === 'with length' ? [box('mvex', box('mehd', u32(0), u32(units)))] : [];
  const moov = box('moov', header, box('trak', Buffer.alloc(40)), ...extra);
  const pictures = box('mdat', Buffer.alloc(pictureBytes, 7));
  return Buffer.concat([box('ftyp', Buffer.from('isom\0\0\0\0isom')), ...(notes === 'first' ? [moov, pictures] : [pictures, moov])]);
}

const element = (id: number[], content: Buffer, unknownSize = false) =>
  Buffer.concat([Buffer.from(id), unknownSize ? Buffer.from([0x01, 255, 255, 255, 255, 255, 255, 255]) : Buffer.from([0x40 | (content.length >> 8), content.length & 255]), content]);

export function webm(seconds: number | null): Buffer {
  const duration = Buffer.alloc(8);
  duration.writeDoubleBE((seconds ?? 0) * 1000);
  const info = element(
    [0x15, 0x49, 0xa9, 0x66],
    Buffer.concat([
      element([0x2a, 0xd7, 0xb1], Buffer.from([0x0f, 0x42, 0x40])),
      ...(seconds === null ? [] : [element([0x44, 0x89], duration)]),
      element([0x4d, 0x80], Buffer.from('test')),
    ]),
  );
  return Buffer.concat([element([0x1a, 0x45, 0xdf, 0xa3], Buffer.from([0x42, 0x86, 0x81, 1])), element([0x18, 0x53, 0x80, 0x67], Buffer.concat([info, Buffer.alloc(300)]), true)]);
}
