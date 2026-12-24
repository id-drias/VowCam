import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { fitWithin, visibleCrop } from '@/client/camera/geometry';
import { stampText } from '@/client/film/date-stamp';
import { gradePixels } from '@/client/film/grade';
import { scrubContainer, scrubJpeg, scrubVideo } from '@/client/image/metadata';

async function photoWithLocation(format: 'jpeg' | 'webp' | 'avif' = 'jpeg'): Promise<Uint8Array> {
  const file = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#3366cc' } })
    .withExif({
      IFD0: { Make: 'TestPhone', DateTime: '2027:06:12 18:45:10' },
      IFD2: { DateTimeOriginal: '2027:06:12 18:45:09', OffsetTimeOriginal: '+02:00' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '36/1 45/1 9/1', GPSLongitudeRef: 'E', GPSLongitude: '3/1 2/1 31/1' },
    })
    .toFormat(format)
    .toBuffer();
  return new Uint8Array(file);
}

describe('location scrubbing', () => {
  it('removes GPS from a JPEG and keeps everything else', async () => {
    const bytes = await photoWithLocation();
    const before = (await sharp(Buffer.from(bytes)).metadata()).exif!;
    const length = bytes.length;

    const result = scrubJpeg(bytes);
    expect(result.removedLocation).toBe(true);
    expect(result.takenAt?.toISOString()).toBe('2027-06-12T16:45:09.000Z');
    expect(bytes.length).toBe(length);

    const after = (await sharp(Buffer.from(bytes)).metadata()).exif!;
    expect(after.equals(before)).toBe(false);
    expect(after.toString('latin1')).toContain('TestPhone');
    expect(scrubJpeg(bytes).removedLocation).toBe(false);
    const { info } = await sharp(Buffer.from(bytes)).raw().toBuffer({ resolveWithObject: true });
    expect(info).toMatchObject({ width: 64, height: 48 });
  });

  // AVIF and HEIC are the same container, and sharp can write the first one.
  it.each(['webp', 'avif'] as const)('removes GPS from a %s photo and keeps the picture', async (format) => {
    const bytes = await photoWithLocation(format);
    const { length } = bytes;
    const pixels = () => sharp(Buffer.from(bytes)).raw().toBuffer();
    const before = await pixels();
    expect((await sharp(Buffer.from(bytes)).metadata()).exif!.includes(Buffer.from([36, 0, 0, 0, 1, 0, 0, 0, 45]))).toBe(true);

    const result = scrubContainer(bytes);
    expect(result).toMatchObject({ removedLocation: true, takenAt: new Date('2027-06-12T16:45:09.000Z') });
    expect(bytes.length).toBe(length);
    const after = (await sharp(Buffer.from(bytes)).metadata()).exif!;
    expect(after.includes(Buffer.from([36, 0, 0, 0, 1, 0, 0, 0, 45]))).toBe(false);
    expect(after.toString('latin1')).toContain('TestPhone');
    expect((await pixels()).equals(before)).toBe(true);
    expect(scrubContainer(bytes).removedLocation).toBe(false);
  });

  it('blanks locations written as XMP text', () => {
    const xmp = 'http://ns.adobe.com/xap/1.0/\0<x exif:GPSLatitude="36,45.15N" exif:GPSLongitude="3,2.5E" keep="yes"/>';
    const body = new TextEncoder().encode(xmp);
    const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, body.length + 2, ...body, 0xff, 0xd9]);
    expect(scrubJpeg(bytes).removedLocation).toBe(true);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).not.toContain('36,45');
    expect(text).toContain('keep="yes"');
  });

  it('blanks the place stored in phone videos without moving a byte', () => {
    const box = (type: string, payload: Uint8Array) => {
      const size = payload.length + 8;
      return Uint8Array.from([size >>> 24, (size >>> 16) & 255, (size >>> 8) & 255, size & 255, ...new TextEncoder().encode(type), ...payload]);
    };
    const text = new TextEncoder().encode('xyz+36.7525+003.0420+021.5/end');
    const file = Uint8Array.from([...box('ftyp', new TextEncoder().encode('isom')), ...box('mdat', new Uint8Array(50)), ...box('moov', text)]);
    const length = file.length;
    expect(scrubVideo(file).removedLocation).toBe(true);
    expect(file.length).toBe(length);
    expect(new TextDecoder().decode(file)).toContain('xyz+00.0000+000.0000+000.0/end');
  });

  it('leaves files it does not understand alone', () => {
    for (const junk of [new Uint8Array(0), new Uint8Array(3), Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1, 2])]) {
      const copy = junk.slice();
      expect(scrubJpeg(junk)).toEqual({ takenAt: null, removedLocation: false });
      scrubVideo(junk);
      scrubContainer(junk);
      expect(junk).toEqual(copy);
    }
  });
});

describe('film grading', () => {
  const pixel = (r: number, g: number, b: number, look: Parameters<typeof gradePixels>[1]) => {
    const data = Uint8ClampedArray.from([r, g, b, 255]);
    gradePixels(data, look);
    return [...data];
  };

  it('leaves clean photos exactly as they are', () => expect(pixel(12, 130, 240, 'clean')).toEqual([12, 130, 240, 255]));

  it('warms greys on golden film and never reaches pure black', () => {
    const [r, , b] = pixel(128, 128, 128, 'golden');
    expect(r! - b!).toBeGreaterThan(15);
    expect(Math.min(...pixel(0, 0, 0, 'golden').slice(0, 3))).toBeGreaterThan(8);
  });

  it('gives party film more contrast than golden', () => {
    const spread = (look: 'golden' | 'party') => pixel(200, 200, 200, look)[1]! - pixel(60, 60, 60, look)[1]!;
    expect(spread('party')).toBeGreaterThan(spread('golden'));
  });

  it('makes mono film neutral, with red, green and blue at sensible greys', () => {
    for (const [r, g, b] of [[255, 0, 0], [0, 255, 0], [0, 0, 255]] as const) {
      const result = pixel(r, g, b, 'mono');
      expect(Math.max(...result.slice(0, 3)) - Math.min(...result.slice(0, 3))).toBeLessThan(6);
    }
  });

  it('keeps brighter things brighter on every stock', () => {
    for (const look of ['golden', 'party', 'mono'] as const) {
      const ramp = Array.from({ length: 52 }, (_, i) => pixel(i * 5, i * 5, i * 5, look)[1]!);
      for (let i = 1; i < ramp.length; i++) expect(ramp[i]!).toBeGreaterThanOrEqual(ramp[i - 1]!);
    }
  });
});

describe('viewfinder geometry', () => {
  it('cuts a portrait picture out of the middle of a landscape sensor', () => {
    expect(visibleCrop({ width: 1920, height: 1080 }, 3 / 4)).toEqual({ x: 555, y: 0, width: 810, height: 1080 });
  });
  it('zooms into the centre', () => {
    expect(visibleCrop({ width: 1200, height: 1600 }, 3 / 4, 2)).toEqual({ x: 300, y: 400, width: 600, height: 800 });
  });
  it('shrinks but never enlarges', () => {
    expect(fitWithin(4032, 3024, 2560)).toEqual({ width: 2560, height: 1920 });
    expect(fitWithin(640, 480, 2560)).toEqual({ width: 640, height: 480 });
  });
  it('prints the date like a compact camera', () => expect(stampText('2027-06-02')).toBe("'27 6 2"));
});
