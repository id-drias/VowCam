import { Readable } from 'node:stream';
import { contentTypeForKey } from '@/lib/media-rules';
import { getStorage } from '@/server/storage';
import { contentDisposition } from '@/server/storage/disposition';
import { LocalStorage, SizeMismatchError } from '@/server/storage/local';

/**
 * Serves the local storage driver. With S3 configured these URLs are never
 * issued and the route answers 404.
 */
type Context = RouteContext<'/api/storage/[...key]'>;

async function authorize(request: Request, context: Context, operation: 'put' | 'get') {
  const storage = getStorage();
  if (!(storage instanceof LocalStorage)) return null;
  const key = (await context.params).key.join('/');
  const claims = storage.verify(key, new URL(request.url).searchParams);
  return claims?.operation === operation ? { storage, claims } : null;
}

export async function PUT(request: Request, context: Context) {
  const access = await authorize(request, context, 'put');
  if (!access) return new Response('Link expired or invalid', { status: 403 });
  const { storage, claims } = access;

  if (request.headers.get('content-type') !== claims.contentType) {
    return new Response('Unexpected content type', { status: 400 });
  }
  if (!request.body) return new Response('Missing body', { status: 400 });

  try {
    await storage.receive(claims.key, request.body, claims.contentLength);
  } catch (error) {
    if (error instanceof SizeMismatchError) return new Response(error.message, { status: 400 });
    throw error;
  }
  return new Response(null, { status: 200 });
}

export async function GET(request: Request, context: Context) {
  const access = await authorize(request, context, 'get');
  if (!access) return new Response('Link expired or invalid', { status: 403 });
  const { storage, claims } = access;

  const object = await storage.head(claims.key);
  if (!object) return new Response('Not found', { status: 404 });

  const headers = new Headers({
    'Content-Type': contentTypeForKey(claims.key),
    'Cache-Control': 'private, max-age=3600, immutable',
    'Accept-Ranges': 'bytes',
  });
  if (claims.downloadAs) headers.set('Content-Disposition', contentDisposition(claims.downloadAs));

  // Safari will not play video without byte ranges.
  const range = parseRange(request.headers.get('range'), object.size);
  if (range === 'invalid') {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${object.size}` } });
  }
  const { start, end } = range ?? { start: 0, end: object.size - 1 };
  headers.set('Content-Length', String(end - start + 1));
  if (range) headers.set('Content-Range', `bytes ${start}-${end}/${object.size}`);

  const stream = Readable.toWeb(storage.readRange(claims.key, start, end)) as ReadableStream<Uint8Array>;
  return new Response(stream, { status: range ? 206 : 200, headers });
}

function parseRange(header: string | null, size: number): { start: number; end: number } | 'invalid' | null {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start > end || start >= size ? 'invalid' : { start, end };
}
