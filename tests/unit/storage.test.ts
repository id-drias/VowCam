import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET, PUT } from '@/app/api/storage/[...key]/route';
import { setStorage } from '@/server/storage';
import { contentDisposition } from '@/server/storage/disposition';
import { LocalStorage } from '@/server/storage/local';

const KEY = 'events/event-1/media-1/photo.jpg';
let root: string;
let storage: LocalStorage;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'storage with spaces-'));
  storage = new LocalStorage(root, 'secret');
  setStorage(storage);
});

afterAll(async () => {
  setStorage(undefined);
  await rm(root, { recursive: true, force: true });
});

const context = (url: string) => ({
  params: Promise.resolve({ key: new URL(url, 'http://x').pathname.replace('/api/storage/', '').split('/') }),
});
const call = (handler: typeof GET, url: string, init?: RequestInit) =>
  handler(new Request(new URL(url, 'http://localhost'), init), context(url));

async function upload(bytes: Uint8Array<ArrayBuffer>, signedSize = bytes.length, type = 'image/jpeg') {
  const target = await storage.signUpload({ key: KEY, contentType: 'image/jpeg', contentLength: signedSize });
  return call(PUT, target.url, {
    method: 'PUT',
    body: bytes,
    headers: { 'Content-Type': type },
    duplex: 'half',
  } as RequestInit);
}

describe('local storage links', () => {
  it('accepts exactly the file that was signed and serves it back', async () => {
    const bytes = Uint8Array.from({ length: 1000 }, (_, i) => i % 256);
    expect((await upload(bytes)).status).toBe(200);

    const response = await call(GET, await storage.signDownload(KEY));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  it('rejects a file larger or smaller than signed, and keeps the old one', async () => {
    expect((await upload(new Uint8Array(2000), 1000)).status).toBe(400);
    expect((await upload(new Uint8Array(500), 1000)).status).toBe(400);
    expect((await storage.head(KEY))?.size).toBe(1000);
  });

  it('rejects another content type', async () => {
    expect((await upload(new Uint8Array(10), 10, 'text/html')).status).toBe(400);
  });

  it('rejects tampered and cross-purpose links', async () => {
    const get = await storage.signDownload(KEY);
    expect((await call(GET, get.replace(/exp=\d+/, 'exp=9999999999'))).status).toBe(403);
    expect((await call(GET, get.replace('media-1', 'media-2'))).status).toBe(403);
    expect((await call(PUT, get, { method: 'PUT', body: 'x' })).status).toBe(403);
  });

  it('refuses keys that climb out of the storage folder', async () => {
    await expect(storage.head('events/../../etc/passwd')).rejects.toThrow(/Unsafe/);
  });

  it('answers byte ranges, which Safari needs for video', async () => {
    const url = await storage.signDownload(KEY);
    const middle = await call(GET, url, { headers: { Range: 'bytes=10-19' } });
    expect(middle.status).toBe(206);
    expect(middle.headers.get('content-range')).toBe('bytes 10-19/1000');
    expect(new Uint8Array(await middle.arrayBuffer())).toEqual(Uint8Array.from({ length: 10 }, (_, i) => i + 10));

    const tail = await call(GET, url, { headers: { Range: 'bytes=-5' } });
    expect(tail.headers.get('content-range')).toBe('bytes 995-999/1000');
    expect((await call(GET, url, { headers: { Range: 'bytes=5000-' } })).status).toBe(416);
  });

  it('gives the same link to everyone within the hour so browsers can cache', async () => {
    expect(await storage.signDownload(KEY)).toBe(await storage.signDownload(KEY));
  });
});

describe('download names', () => {
  it('keep accents and drop quotes', () => {
    const header = contentDisposition('Léa "&" Samir.zip');
    expect(header).toContain('filename="Lea _&_ Samir.zip"');
    expect(header).toContain("filename*=UTF-8''L%C3%A9a%20%22%26%22%20Samir.zip");
  });
});
