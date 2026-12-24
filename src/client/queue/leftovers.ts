import { developShot } from '@/client/film/film-lab';
import { announce } from './channel';
import { finishRaw, getFiles, listQueue } from './db';

/** Younger than this, and another tab may still be working on it. */
const ABANDONED_AFTER_MS = 5000;

/** Finishes shots whose tab was closed between the click of the shutter and the finished print. */
export async function developLeftovers(eventId: string): Promise<void> {
  const raw = (await listQueue(eventId)).filter((item) => item.state === 'raw');
  for (const item of raw) {
    const age = Date.now() - item.createdAt;
    if (age < ABANDONED_AFTER_MS) await new Promise((resolve) => setTimeout(resolve, ABANDONED_AFTER_MS - age));
    const files = await getFiles(item.clientId);
    if (!files || !item.film) continue;

    const print = await developFrom(files.original, item.film).catch((error: unknown) => {
      console.error('[queue] sending the plain frame', error);
      return { image: files.original, thumbnail: null };
    });
    await finishRaw(item.clientId, print);
    announce({ type: 'changed' });
  }
}

async function developFrom(bytes: ArrayBuffer, film: Parameters<typeof developShot>[0]['options']) {
  const source = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
  const crop = { x: 0, y: 0, width: source.width, height: source.height };
  return developShot({ source, crop, options: film }, () => {});
}
