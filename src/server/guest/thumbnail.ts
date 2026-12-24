import 'server-only';
import { buffer } from 'node:stream/consumers';
import sharp from 'sharp';
import { getStorage } from '@/server/storage';

export const THUMBNAIL_EDGE = 720;

/** Best effort: formats the server cannot decode (some HEIC files) simply go without a preview. */
export async function makeThumbnail(sourceKey: string, targetKey: string): Promise<boolean> {
  const storage = getStorage();
  try {
    const original = await buffer(await storage.read(sourceKey));
    const small = await sharp(original)
      .rotate()
      .resize({ width: THUMBNAIL_EDGE, height: THUMBNAIL_EDGE, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 74, mozjpeg: true })
      .toBuffer();
    await storage.write(targetKey, small, 'image/jpeg');
    return true;
  } catch (error) {
    console.warn(`[media] no thumbnail for ${sourceKey}:`, (error as Error).message);
    return false;
  }
}
