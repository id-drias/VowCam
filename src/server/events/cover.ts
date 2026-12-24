import 'server-only';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { getDb, schema } from '@/server/db';
import type { EventRow } from '@/server/db/schema';
import { getStorage, storageKeys } from '@/server/storage';

const { events } = schema;
const LONG_EDGE = 1600;
const PHOTO_FORMATS: (string | undefined)[] = ['jpeg', 'png', 'webp'];

/**
 * Stores a cover photo. It is drawn again from its pixels, which drops the
 * location and anything else hidden in the file. Returns null if it is not a picture.
 */
export async function setCover(event: EventRow, bytes: Uint8Array): Promise<string | null> {
  let cover: Buffer;
  try {
    const photo = sharp(bytes, { limitInputPixels: 60_000_000 });
    if (!PHOTO_FORMATS.includes((await photo.metadata()).format)) return null;
    cover = await photo
      .rotate()
      .resize({ width: LONG_EDGE, height: LONG_EDGE, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82 })
      .toBuffer();
  } catch {
    return null;
  }
  const key = storageKeys.cover(event.id, randomUUID(), 'jpg');
  await getStorage().write(key, cover, 'image/jpeg');
  await pointTo(event, key);
  return getStorage().signDownload(key);
}

export const removeCover = (event: EventRow) => pointTo(event, null);

async function pointTo(event: EventRow, key: string | null): Promise<void> {
  const db = await getDb();
  await db.update(events).set({ coverKey: key, updatedAt: new Date() }).where(eq(events.id, event.id));
  if (event.coverKey) await getStorage().remove([event.coverKey]);
}
