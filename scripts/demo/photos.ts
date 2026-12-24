import sharp from 'sharp';
import { dateStampPath, stampText } from '@/client/film/date-stamp';
import { randomFrom } from '@/client/film/develop';
import { gradePixels } from '@/client/film/grade';
import type { FilmLook } from '@/lib/event-rules';
import { sceneSvg, type Scene } from '@/lib/scenes';

export interface DemoPhoto {
  original: Buffer;
  thumbnail: Buffer;
  width: number;
  height: number;
}

const LONG_SIDE = 1600;
const GRAIN: Record<FilmLook, number> = { golden: 22, party: 30, mono: 34, clean: 0 };

/** Draws a scene the way a phone would have shot it: a little crooked, then graded, grained and dated. */
export async function takeDemoPhoto(scene: Scene, look: FilmLook, eventDate: string | null, seed: number): Promise<DemoPhoto> {
  const random = randomFrom(seed);
  const scale = LONG_SIDE / Math.max(scene.width, scene.height);
  const width = Math.round(scene.width * scale);
  const height = Math.round(scene.height * scale);
  const zoom = 1.06 + random() * 0.22;

  const frame = sharp(Buffer.from(sceneSvg(scene)), { density: 72 * scale * zoom })
    .resize(Math.round(width * zoom), Math.round(height * zoom), { fit: 'fill' })
    .flop(random() < 0.4)
    .extract({
      left: Math.round(random() * width * (zoom - 1)),
      top: Math.round(random() * height * (zoom - 1)),
      width,
      height,
    });
  const { data } = await frame.modulate({ brightness: 0.9 + random() * 0.2 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  gradePixels(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), look);
  for (let i = 0; i < data.length; i += 4) {
    const grain = (random() + random() - 1) * GRAIN[look];
    for (let channel = 0; channel < 3; channel++) data[i + channel] = Math.max(0, Math.min(255, data[i + channel]! + grain));
  }

  const original = await sharp(data, { raw: { width, height, channels: 4 } })
    .composite([{ input: overlay(width, height, look, eventDate) }])
    .jpeg({ quality: 80 })
    .toBuffer();
  const thumbnail = await sharp(original).resize(640, 640, { fit: 'inside' }).jpeg({ quality: 72 }).toBuffer();
  return { original, thumbnail, width, height };
}

/** Dark corners and the orange date. */
function overlay(width: number, height: number, look: FilmLook, eventDate: string | null): Buffer {
  const corners =
    look === 'clean'
      ? ''
      : `<radialGradient id="v" r="0.75"><stop offset="0.55" stop-color="#080410" stop-opacity="0"/><stop offset="1" stop-color="#080410" stop-opacity="0.42"/></radialGradient><rect width="100%" height="100%" fill="url(#v)"/>`;
  const date = eventDate && dateStampPath(stampText(eventDate), width, height).path;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${corners}${date ? `<path d="${date}" fill="none" stroke="#ff4600" stroke-opacity="0.35" stroke-width="7"/><path d="${date}" fill="#ff8a2b"/>` : ''}</svg>`,
  );
}
