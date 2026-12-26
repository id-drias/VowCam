import 'server-only';
import { inArray, lte } from 'drizzle-orm';
import { getDb, schema, type Transaction } from '@/server/db';
import type { MediaItemRow } from '@/server/db/schema';
import { getStorage } from '@/server/storage';

const { droppedFiles } = schema;

/**
 * Files that belong to nothing any more are removed twice. A phone may still be sending when its photo is deleted, and
 * its link works for a while; and storage does not always answer the first time.
 */
const SECOND_PASS_MS = 24 * 60 * 60_000;
const BATCH = 1000;
const BATCHES_PER_RUN = 20;

type Files = Pick<MediaItemRow, 'storageKey' | 'thumbnailKey' | 'cleanKey'>;

/** Call in the transaction that deletes the rows, and pass the result to `removeFiles` after it. */
export async function noteDropped(tx: Transaction, items: Files[], others: (string | null)[] = []): Promise<string[]> {
  const keys = items
    .flatMap((item) => [item.storageKey, item.thumbnailKey, item.cleanKey])
    .concat(others)
    .filter((key): key is string => key !== null);
  const removeAfter = new Date(Date.now() + SECOND_PASS_MS);
  for (let start = 0; start < keys.length; start += BATCH) {
    await tx.insert(droppedFiles).values(keys.slice(start, start + BATCH).map((key) => ({ key, removeAfter }))).onConflictDoNothing();
  }
  return keys;
}

/** The first pass, right away. What fails here is left to the second. */
export async function removeFiles(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await getStorage()
    .remove(keys)
    .catch((error: unknown) => console.error('[media] some files are left for the daily clean-up', error));
}

/** The second pass, once nothing can arrive any more. */
export async function removeDroppedFiles(now: Date): Promise<void> {
  const db = await getDb();
  for (let batch = 0; batch < BATCHES_PER_RUN; batch++) {
    const due = await db.select({ key: droppedFiles.key }).from(droppedFiles).where(lte(droppedFiles.removeAfter, now)).limit(BATCH);
    if (due.length === 0) return;
    const keys = due.map((file) => file.key);
    await getStorage().remove(keys);
    await db.delete(droppedFiles).where(inArray(droppedFiles.key, keys));
  }
}
