import 'server-only';
import type { Readable } from 'node:stream';
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { AppConfig } from '@/server/env';
import { contentDisposition } from './disposition';
import type { GetOptions, PutRequest, StorageDriver, StoredObject, UploadTarget } from './types';

const UPLOAD_TTL_SECONDS = 15 * 60;
const DOWNLOAD_WINDOW_SECONDS = 60 * 60;

/** Works with AWS S3, Cloudflare R2, Supabase Storage, MinIO and other S3-compatible stores. */
export class S3Storage implements StorageDriver {
  readonly kind = 's3';
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(options: Extract<AppConfig['storage'], { kind: 's3' }>) {
    this.bucket = options.bucket;
    this.client = new S3Client({
      region: options.region,
      endpoint: options.endpoint,
      forcePathStyle: options.forcePathStyle,
      credentials:
        options.accessKeyId && options.secretAccessKey
          ? { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey }
          : undefined,
      // Checksum headers would become part of the signature, and browsers cannot send them.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  /** The signature covers the type and exact size, so a signed URL cannot be reused for a bigger or different file. */
  async signUpload({ key, contentType, contentLength }: PutRequest): Promise<UploadTarget> {
    const url = await getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType, ContentLength: contentLength }),
      { expiresIn: UPLOAD_TTL_SECONDS, signableHeaders: new Set(['host', 'content-type', 'content-length']) },
    );
    return { url, method: 'PUT', headers: { 'Content-Type': contentType } };
  }

  /**
   * Signing times are rounded to the hour. Everyone asking within the same hour
   * gets the same URL, which lets browsers reuse photos they already downloaded.
   */
  async signDownload(key: string, options: GetOptions = {}): Promise<string> {
    const windowMs = DOWNLOAD_WINDOW_SECONDS * 1000;
    const signingDate = new Date(Math.floor(Date.now() / windowMs) * windowMs);
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: options.downloadAs ? contentDisposition(options.downloadAs) : undefined,
        ResponseCacheControl: `private, max-age=${DOWNLOAD_WINDOW_SECONDS}, immutable`,
      }),
      { expiresIn: DOWNLOAD_WINDOW_SECONDS * 2, signingDate },
    );
  }

  async head(key: string): Promise<StoredObject | null> {
    try {
      const result = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: result.ContentLength ?? 0, contentType: result.ContentType ?? 'application/octet-stream' };
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async readBytes(key: string, start: number, length: number): Promise<Uint8Array> {
    const result = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=${start}-${start + length - 1}` }),
    );
    return (await result.Body?.transformToByteArray()) ?? new Uint8Array();
  }

  async read(key: string): Promise<Readable> {
    const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!result.Body) throw new Error(`Empty object: ${key}`);
    return result.Body as Readable;
  }

  async write(key: string, body: Uint8Array, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }

  async remove(keys: string[]): Promise<void> {
    for (let start = 0; start < keys.length; start += 1000) {
      const batch = keys.slice(start, start + 1000);
      await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
        }),
      );
    }
  }
}

function isMissing(error: unknown): boolean {
  const { name, $metadata } = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return name === 'NotFound' || name === 'NoSuchKey' || $metadata?.httpStatusCode === 404;
}
