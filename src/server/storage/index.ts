import 'server-only';
import { config } from '@/server/env';
import { LocalStorage } from './local';
import { S3Storage } from './s3';
import type { StorageDriver } from './types';

let driver: StorageDriver | undefined;

export function getStorage(): StorageDriver {
  if (!driver) {
    const { storage, authSecret } = config();
    driver = storage.kind === 's3' ? new S3Storage(storage) : new LocalStorage(storage.dir, authSecret);
  }
  return driver;
}

/** Tests point this at a temporary folder. */
export function setStorage(next: StorageDriver | undefined): void {
  driver = next;
}

export { storageKeys } from './keys';
export type { StorageDriver, UploadTarget } from './types';
