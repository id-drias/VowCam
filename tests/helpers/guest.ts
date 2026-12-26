import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { POST as join } from '@/app/api/e/[slug]/join/route';
import { POST as complete } from '@/app/api/e/[slug]/uploads/[mediaId]/complete/route';
import { POST as reserve } from '@/app/api/e/[slug]/uploads/route';
import { PUT } from '@/app/api/storage/[...key]/route';
import type { EventRow } from '@/server/db/schema';

const json = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost:3000${url}`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...headers },
  });

export async function joinAs(event: EventRow, body: Record<string, unknown> = { key: event.joinCode }) {
  const response = await join(json(`/api/e/${event.slug}/join`, body), { params: Promise.resolve({ slug: event.slug }) });
  return { response, body: (await response.json()) as { token: string; error?: string; guest: { id: string; shotsUsed: number; displayName: string | null } } };
}

export const jpeg = (width = 60, height = 80) =>
  sharp({ create: { width, height, channels: 3, background: '#f0a428' } }).jpeg().toBuffer();

export interface Upload {
  clientId?: string;
  bytes?: Buffer;
  kind?: string;
  source?: string;
  mimeType?: string;
  capturedAt?: string;
  thumbnailBytes?: number;
  cleanBytes?: number;
  durationMs?: number;
  /** Books this much without having it. */
  sizeBytes?: number;
}

/** Plays the part of a phone, one request at a time. */
export function phone(event: EventRow, token: string) {
  const auth = { Authorization: `Bearer ${token}` };
  return {
    async reserve(upload: Upload = {}) {
      const bytes = upload.bytes ?? (await jpeg());
      const response = await reserve(
        json(
          `/api/e/${event.slug}/uploads`,
          {
            clientId: upload.clientId ?? randomUUID(),
            kind: upload.kind ?? 'PHOTO',
            source: upload.source ?? 'camera',
            mimeType: upload.mimeType ?? 'image/jpeg',
            sizeBytes: upload.sizeBytes ?? bytes.length,
            thumbnailBytes: upload.thumbnailBytes,
            cleanBytes: upload.cleanBytes,
            durationMs: upload.durationMs,
            width: 60,
            height: 80,
            capturedAt: upload.capturedAt ?? new Date().toISOString(),
          },
          auth,
        ),
        { params: Promise.resolve({ slug: event.slug }) },
      );
      const body = (await response.json()) as {
        error?: string;
        mediaId: string;
        done: boolean;
        shotsUsed: number;
        targets: { original: { url: string; headers: Record<string, string> }; thumbnail: { url: string } | null } | null;
      };
      return { status: response.status, body, bytes };
    },
    async send(url: string, bytes: Buffer, type = 'image/jpeg') {
      const key = new URL(url, 'http://x').pathname.replace('/api/storage/', '').split('/');
      return PUT(
        new Request(new URL(url, 'http://localhost:3000'), {
          method: 'PUT',
          body: new Uint8Array(bytes),
          headers: { 'Content-Type': type },
          duplex: 'half',
        } as RequestInit),
        { params: Promise.resolve({ key }) },
      );
    },
    async complete(mediaId: string) {
      const response = await complete(json(`/api/e/${event.slug}/uploads/${mediaId}/complete`, {}, auth), {
        params: Promise.resolve({ slug: event.slug, mediaId }),
      });
      return { status: response.status, body: (await response.json()) as { error?: string } };
    },
    async shoot(upload: Upload = {}) {
      const { body, bytes, status } = await this.reserve(upload);
      if (!body.targets) return { status, body, mediaId: undefined };
      await this.send(body.targets.original.url, bytes, upload.mimeType ?? 'image/jpeg');
      return { ...(await this.complete(body.mediaId)), mediaId: body.mediaId };
    },
  };
}
