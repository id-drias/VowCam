import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { readDuration } from '@/lib/media-duration';
import { isTooLong } from '@/lib/media-rules';
import { mp4, webm } from '../helpers/clips';

/** Like storage: only the bytes asked for, and a list of what was asked. */
function reader(file: Uint8Array) {
  const reads: number[] = [];
  const read = async (start: number, length: number) => {
    reads.push(length);
    if (start < 0 || length <= 0 || start + length > file.length) throw new Error(`read ${length} at ${start} of ${file.length}`);
    return new Uint8Array(file.subarray(start, start + length));
  };
  return { reads, measure: (type: string) => readDuration(read, file.length, type) };
}

describe('how long a clip plays', () => {
  it.each([
    ['from a phone', mp4(300), 'video/quicktime', 300_000],
    ['from the web', mp4(12.5, { notes: 'first' }), 'video/mp4;codecs=avc1', 12_500],
    ['with 64-bit numbers', mp4(4000, { long: true }), 'video/mp4', 4_000_000],
    ['recorded in fragments', mp4(31, { notes: 'first', fragments: 'with length' }), 'video/mp4', 31_000],
    ['of sound only', mp4(95), 'audio/mp4', 95_000],
    ['as WebM', webm(61.2), 'video/webm', 61_200],
  ])('%s', async (_, file, type, expected) => expect(await reader(file).measure(type)).toBe(expected));

  it('reads a real clip', async () => {
    const file = await readFile('scripts/demo/sparklers.mp4');
    const { reads, measure } = reader(file);
    const length = await measure('video/mp4');
    expect(length).toBeGreaterThan(3500);
    expect(length).toBeLessThan(4500);
    // Not the whole file: on the server every read is a request.
    expect(reads.length).toBeLessThan(10);
    expect(reads.reduce((sum, bytes) => sum + bytes, 0)).toBeLessThan(70_000);
  });

  it('says so when the file does not tell', async () => {
    const files: [Uint8Array, string][] = [
      [mp4(30, { fragments: 'without length' }), 'video/mp4'],
      [webm(null), 'video/webm'],
      [Buffer.from('OggS nothing in here'), 'audio/ogg'],
      [Buffer.alloc(0), 'video/mp4'],
      [Buffer.alloc(500), 'video/mp4'],
      [Buffer.alloc(500), 'video/webm'],
      [Buffer.alloc(500, 0xff), 'video/webm'],
      [mp4(30).subarray(0, 40), 'video/mp4'],
      [mp4(30).subarray(0, -130), 'video/mp4'],
    ];
    for (const [file, type] of files) expect(await reader(file).measure(type)).toBeNull();
  });

  it('gives up on files made to keep it busy', async () => {
    const { reads, measure } = reader(Buffer.concat(Array.from({ length: 5000 }, () => Buffer.from('\0\0\0\x08free', 'latin1'))));
    expect(await measure('video/mp4')).toBeNull();
    expect(reads.length).toBeLessThan(40);
  });
});

it('gives clips a moment more than the limit, and photos none at all', () => {
  expect(isTooLong('VIDEO', 30_900, 30)).toBe(false);
  expect(isTooLong('VIDEO', 33_000, 30)).toBe(true);
  expect(isTooLong('VIDEO', 33_000, 60)).toBe(false);
  expect(isTooLong('AUDIO', 91_000, 0)).toBe(false);
  expect(isTooLong('AUDIO', 95_000, 60)).toBe(true);
  expect(isTooLong('VIDEO', null, 30)).toBe(false);
  expect(isTooLong('PHOTO', 95_000, 30)).toBe(false);
});
