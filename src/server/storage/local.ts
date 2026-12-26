import 'server-only';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { contentTypeForKey } from '@/lib/media-rules';
import { isSafeKey } from './keys';
import type { GetOptions, PutRequest, StorageDriver, StoredObject, UploadTarget } from './types';

const UPLOAD_TTL_SECONDS = 15 * 60;
const DOWNLOAD_WINDOW_SECONDS = 60 * 60;

export interface LocalClaims {
  operation: 'put' | 'get';
  key: string;
  expires: number;
  contentType: string;
  contentLength: number;
  downloadAs: string;
}

/**
 * Stores files on disk and mimics presigned URLs with an HMAC, so development
 * exercises the same upload path as production.
 */
export class LocalStorage implements StorageDriver {
  readonly kind = 'local';

  constructor(
    private readonly root: string,
    private readonly secret: string,
  ) {}

  async signUpload({ key, contentType, contentLength }: PutRequest): Promise<UploadTarget> {
    const url = this.sign({
      operation: 'put',
      key,
      contentType,
      contentLength,
      downloadAs: '',
      expires: Math.floor(Date.now() / 1000) + UPLOAD_TTL_SECONDS,
    });
    return { url, method: 'PUT', headers: { 'Content-Type': contentType } };
  }

  async signDownload(key: string, options: GetOptions = {}): Promise<string> {
    const window = Math.floor(Date.now() / 1000 / DOWNLOAD_WINDOW_SECONDS);
    return this.sign({
      operation: 'get',
      key,
      contentType: '',
      contentLength: 0,
      downloadAs: options.downloadAs ?? '',
      expires: (window + 2) * DOWNLOAD_WINDOW_SECONDS,
    });
  }

  async head(key: string): Promise<StoredObject | null> {
    try {
      const { size } = await stat(this.resolve(key));
      return { size, contentType: contentTypeForKey(key) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async readBytes(key: string, start: number, length: number): Promise<Uint8Array> {
    const file = await open(this.resolve(key), 'r');
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, start);
      return buffer.subarray(0, bytesRead);
    } finally {
      await file.close();
    }
  }

  async read(key: string): Promise<Readable> {
    return createReadStream(this.resolve(key));
  }

  readRange(key: string, start: number, end: number): Readable {
    return createReadStream(this.resolve(key), { start, end });
  }

  async write(key: string, body: Uint8Array): Promise<void> {
    await this.replace(key, (temporary) => writeFile(temporary, body));
  }

  /** Streams a request body to disk and rejects it if the size is not exactly what was signed. */
  async receive(key: string, body: ReadableStream<Uint8Array>, expectedBytes: number): Promise<void> {
    let received = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        received += chunk.length;
        done(received > expectedBytes ? new SizeMismatchError() : null, chunk);
      },
      flush(done) {
        done(received === expectedBytes ? null : new SizeMismatchError());
      },
    });
    await this.replace(key, (temporary) =>
      pipeline(Readable.fromWeb(body as Parameters<typeof Readable.fromWeb>[0]), counter, createWriteStream(temporary)),
    );
  }

  async remove(keys: string[]): Promise<void> {
    await Promise.all(keys.map((key) => rm(this.resolve(key), { force: true })));
  }

  verify(key: string, params: URLSearchParams): LocalClaims | null {
    const claims: LocalClaims = {
      operation: params.get('op') === 'put' ? 'put' : 'get',
      key,
      expires: Number(params.get('exp')),
      contentType: params.get('type') ?? '',
      contentLength: Number(params.get('size') ?? 0),
      downloadAs: params.get('name') ?? '',
    };
    const given = Buffer.from(params.get('sig') ?? '', 'base64url');
    const expected = this.signature(claims);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    if (!Number.isFinite(claims.expires) || claims.expires < Date.now() / 1000) return null;
    return isSafeKey(key) ? claims : null;
  }

  private sign(claims: LocalClaims): string {
    const params = new URLSearchParams({ op: claims.operation, exp: String(claims.expires) });
    if (claims.contentType) params.set('type', claims.contentType);
    if (claims.contentLength) params.set('size', String(claims.contentLength));
    if (claims.downloadAs) params.set('name', claims.downloadAs);
    params.set('sig', this.signature(claims).toString('base64url'));
    return `/api/storage/${claims.key}?${params}`;
  }

  private signature(claims: LocalClaims): Buffer {
    const message = JSON.stringify([
      claims.operation,
      claims.key,
      claims.expires,
      claims.contentType,
      claims.contentLength,
      claims.downloadAs,
    ]);
    return createHmac('sha256', this.secret).update(`local-storage:${message}`).digest();
  }

  private resolve(key: string): string {
    if (!isSafeKey(key)) throw new Error(`Unsafe storage key: ${key}`);
    return path.join(this.root, ...key.split('/'));
  }

  private async replace(key: string, produce: (temporary: string) => Promise<void>): Promise<void> {
    const target = this.resolve(key);
    const temporary = `${target}.${randomUUID()}.tmp`;
    await mkdir(path.dirname(target), { recursive: true });
    try {
      await produce(temporary);
      await rename(temporary, target);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }
}

export class SizeMismatchError extends Error {
  constructor() {
    super('The upload did not match its signed size.');
    this.name = 'SizeMismatchError';
  }
}
