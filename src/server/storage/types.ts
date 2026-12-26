import type { Readable } from 'node:stream';

export interface UploadTarget {
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
}

export interface PutRequest {
  key: string;
  contentType: string;
  contentLength: number;
}

export interface GetOptions {
  /** Sends the file as a download with this name. */
  downloadAs?: string;
}

export interface StoredObject {
  size: number;
  contentType: string;
}

/**
 * Everything the app needs from object storage. Phones and browsers only ever
 * talk to signed URLs, so both drivers look identical from the outside.
 */
export interface StorageDriver {
  readonly kind: 's3' | 'local';
  signUpload(request: PutRequest): Promise<UploadTarget>;
  signDownload(key: string, options?: GetOptions): Promise<string>;
  head(key: string): Promise<StoredObject | null>;
  /** Part of a file, for looking at what it says about itself. */
  readBytes(key: string, start: number, length: number): Promise<Uint8Array>;
  read(key: string): Promise<Readable>;
  write(key: string, body: Uint8Array, contentType: string): Promise<void>;
  remove(keys: string[]): Promise<void>;
}
