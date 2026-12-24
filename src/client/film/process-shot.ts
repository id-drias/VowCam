import { fitWithin, type Crop } from '@/client/camera/geometry';
import { context2d, develop, type AnyCanvas, type CanvasFactory, type DevelopOptions } from './develop';

/** 5 megapixels: a sharp 20 cm print, at a size that still uploads over venue Wi-Fi. */
export const MAX_PHOTO_EDGE = 2560;
export const THUMBNAIL_EDGE = 720;

export interface ShotJob {
  source: ImageBitmap | HTMLCanvasElement;
  crop: Crop;
  options: DevelopOptions;
}

/** The frame as the sensor saw it, ready to be put somewhere safe before anything else happens. */
export interface RawShot {
  bytes: ArrayBuffer;
  width: number;
  height: number;
}

export interface Print {
  image: ArrayBuffer;
  thumbnail: ArrayBuffer;
}

/** Hands over the raw frame first, then spends its time on the finished print and a thumbnail. */
export async function processShot(job: ShotJob, makeCanvas: CanvasFactory, onRaw: (raw: RawShot) => void): Promise<Print> {
  const { x, y, width: sourceWidth, height: sourceHeight } = job.crop;
  const { width, height } = fitWithin(sourceWidth, sourceHeight, MAX_PHOTO_EDGE);
  const canvas = makeCanvas(width, height);
  const ctx = context2d(canvas);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(job.source, x, y, sourceWidth, sourceHeight, 0, 0, width, height);
  onRaw({ bytes: await encode(canvas, 0.92), width, height });

  develop(canvas, job.options, makeCanvas);
  const image = await encode(canvas, 0.9);
  const thumbnail = await encode(shrink(canvas, width, height, makeCanvas), 0.76);
  return { image, thumbnail };
}

export function shrink(source: CanvasImageSource, width: number, height: number, makeCanvas: CanvasFactory): AnyCanvas {
  const size = fitWithin(width, height, THUMBNAIL_EDGE);
  const canvas = makeCanvas(size.width, size.height);
  const ctx = context2d(canvas);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, size.width, size.height);
  return canvas;
}

export async function encode(canvas: AnyCanvas, quality: number): Promise<ArrayBuffer> {
  const blob =
    'convertToBlob' in canvas
      ? await canvas.convertToBlob({ type: 'image/jpeg', quality })
      : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob || blob.size === 0) throw new Error('The picture could not be encoded.');
  return blob.arrayBuffer();
}
