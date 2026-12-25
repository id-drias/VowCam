import 'server-only';
import { buffer } from 'node:stream/consumers';
import { makeZip, predictLength } from 'client-zip';
import type { EventRow } from '@/server/db/schema';
import { getStorage, type StorageDriver } from '@/server/storage';
import { downloadName, safeFileName } from './names';
import type { ExportRow } from './queries';

const GB = 1024 ** 3;

/**
 * Big albums come as several ZIPs, so a broken download never costs the whole
 * album. Vercel ends every response after five minutes, which on a 15 Mbit/s
 * connection is about half a gigabyte.
 */
export const PART_BYTES = process.env.VERCEL ? GB / 2 : 2 * GB;

const FOLDERS = { PHOTO: 'Photos', VIDEO: 'Videos', AUDIO: 'Voice notes' } as const;
const SMALL_FILE_BYTES = 8 * 1024 ** 2;
const READ_AHEAD = 4;

export interface ExportFile {
  key: string;
  name: string;
  size: number;
  lastModified: Date;
}

/**
 * Decides every name and folder up front, so all parts unzip into one tidy album.
 * `given` holds the names of files in parts that were handed out before, by key: those stay as they are.
 * `reserved` are all names that may already be on the hosts' computer, so nothing else gets them.
 */
export function planExport(
  event: Pick<EventRow, 'title' | 'timezone'>,
  rows: ExportRow[],
  cleanSizes: Map<string, number>,
  given: ReadonlyMap<string, string> = new Map(),
  reserved: readonly string[] = [],
): ExportFile[] {
  // A new title must not split the album over two folders.
  const root = reserved[0]?.split('/')[0] ?? safeFileName(event.title, 'Photos');
  const taken = new Set(reserved.map((name) => name.slice(root.length + 1).toLowerCase()));
  const unique = (folder: string, name: string) => {
    const dot = name.lastIndexOf('.');
    let candidate = name;
    for (let copy = 2; taken.has(`${folder}/${candidate}`.toLowerCase()); copy++) {
      candidate = `${name.slice(0, dot)} (${copy})${name.slice(dot)}`;
    }
    taken.add(`${folder}/${candidate}`.toLowerCase());
    return `${root}/${folder}/${candidate}`;
  };

  return rows.flatMap(({ item, by }) => {
    const name = downloadName(item, by, event.timezone);
    const files: ExportFile[] = [
      { key: item.storageKey, name: given.get(item.storageKey) ?? unique(FOLDERS[item.type], name), size: item.sizeBytes, lastModified: item.capturedAt },
    ];
    const cleanSize = item.cleanKey ? cleanSizes.get(item.cleanKey) : undefined;
    if (item.cleanKey && cleanSize) {
      const cleanName = given.get(item.cleanKey) ?? unique('Photos without film look', name);
      files.push({ key: item.cleanKey, name: cleanName, size: cleanSize, lastModified: item.capturedAt });
    }
    return files;
  });
}

/** Clean copies are extras, so their sizes live in storage rather than in the database. */
export async function readCleanSizes(rows: ExportRow[]): Promise<Map<string, number>> {
  const keys = rows.map((row) => row.item.cleanKey).filter((key): key is string => key !== null);
  const sizes = new Map<string, number>();
  const storage = getStorage();
  const queue = [...keys];
  const worker = async () => {
    for (let key = queue.shift(); key; key = queue.shift()) {
      const object = await storage.head(key);
      if (object) sizes.set(key, object.size);
    }
  };
  await Promise.all(Array.from({ length: 16 }, worker));
  return sizes;
}

export function splitIntoParts(files: ExportFile[], maxBytes = PART_BYTES): ExportFile[][] {
  const parts: ExportFile[][] = [];
  let size = Infinity;
  for (const file of files) {
    if (size + file.size > maxBytes) {
      parts.push([]);
      size = 0;
    }
    parts.at(-1)!.push(file);
    size += file.size;
  }
  return parts;
}

/**
 * Streams a ZIP without ever holding more than a few photos in memory. Pictures
 * and videos are already compressed, so they are stored as they are, which also
 * makes the final size known before the first byte.
 */
export function streamZip(files: ExportFile[]): { stream: ReadableStream<Uint8Array>; length: bigint } {
  const metadata = files.map(({ name, size, lastModified }) => ({ name, size, lastModified }));
  return { stream: makeZip(zipEntries(files, getStorage())), length: predictLength(metadata) };
}

async function* zipEntries(files: ExportFile[], storage: StorageDriver) {
  // Small files are fetched a few ahead to hide storage latency. Big ones are opened only when their turn comes.
  const load = (file: ExportFile) => {
    const data = file.size <= SMALL_FILE_BYTES ? storage.read(file.key).then(buffer) : Promise.resolve(null);
    data.catch(() => {}); // Reported below, when its turn comes.
    return { file, data };
  };
  const ahead: ReturnType<typeof load>[] = [];
  let next = 0;
  while (ahead.length > 0 || next < files.length) {
    while (ahead.length < READ_AHEAD && next < files.length) ahead.push(load(files[next++]!));
    const { file, data } = ahead.shift()!;
    const { name, size, lastModified } = file;
    yield { name, size, lastModified, input: (await data) ?? (await storage.read(file.key)) };
  }
}
