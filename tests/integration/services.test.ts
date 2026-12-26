import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseHandle } from '@/server/db';
import { users } from '@/server/db/schema';
import { S3Storage } from '@/server/storage/s3';

/**
 * Optional checks against real services, skipped unless these variables are set.
 * docker-compose.yml starts a suitable Postgres; any empty S3-compatible bucket will do.
 *   TEST_DATABASE_URL, TEST_S3_ENDPOINT, TEST_S3_BUCKET, TEST_S3_KEY, TEST_S3_SECRET
 */
const { TEST_DATABASE_URL, TEST_S3_ENDPOINT, TEST_S3_BUCKET, TEST_S3_KEY, TEST_S3_SECRET } = process.env;

describe.skipIf(!TEST_DATABASE_URL)('a real Postgres server', () => {
  let handle: DatabaseHandle;
  beforeAll(async () => {
    handle = await openDatabase({ kind: 'postgres', url: TEST_DATABASE_URL!, poolMax: 4 });
  });
  afterAll(() => handle.close());

  it('runs the same migrations and queries', async () => {
    await handle.migrate();
    const id = `check-${Date.now()}`;
    const [user] = await handle.db.insert(users).values({ id, name: 'Check', email: `${id}@example.com` }).returning();
    expect(user?.createdAt).toBeInstanceOf(Date);
    await handle.db.delete(users).where(eq(users.id, id));
  });
});

describe.skipIf(!TEST_S3_ENDPOINT)('an S3-compatible bucket', () => {
  const storage = new S3Storage({
    kind: 's3',
    bucket: TEST_S3_BUCKET ?? 'photos',
    region: 'us-east-1',
    endpoint: TEST_S3_ENDPOINT,
    accessKeyId: TEST_S3_KEY,
    secretAccessKey: TEST_S3_SECRET,
    forcePathStyle: true,
  });
  const key = 'events/e1/m1/photo.jpg';
  const bytes = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7) % 256);
  const send = (target: Awaited<ReturnType<S3Storage['signUpload']>>, body: Uint8Array<ArrayBuffer>, headers = target.headers) =>
    fetch(target.url, { method: target.method, headers, body });

  it('takes a direct upload of exactly the signed file', async () => {
    const target = await storage.signUpload({ key, contentType: 'image/jpeg', contentLength: bytes.length });
    expect((await send(target, bytes)).status).toBe(200);
    expect(await storage.head(key)).toEqual({ size: 5000, contentType: 'image/jpeg' });
    expect(await storage.readBytes(key, 0, 16)).toEqual(bytes.subarray(0, 16));
    expect(await storage.readBytes(key, 4, 8)).toEqual(bytes.subarray(4, 12));
  });

  it('refuses a bigger file or another type on the same link', async () => {
    const target = await storage.signUpload({ key, contentType: 'image/jpeg', contentLength: 100 });
    expect((await send(target, bytes)).status).toBe(403);
    expect((await send(target, bytes.slice(0, 100), { 'Content-Type': 'text/html' })).status).toBe(403);
  });

  it('serves stable signed downloads with a file name', async () => {
    const url = await storage.signDownload(key, { downloadAs: 'Léa.jpg' });
    expect(url).toBe(await storage.signDownload(key, { downloadAs: 'Léa.jpg' }));
    const response = await fetch(url);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain("filename*=UTF-8''L%C3%A9a.jpg");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  it('writes, reads and removes files from the server side', async () => {
    const other = 'events/e1/m2/thumb.jpg';
    await storage.write(other, bytes, 'image/jpeg');
    const chunks: Buffer[] = [];
    for await (const chunk of await storage.read(other)) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).length).toBe(5000);
    await storage.remove([key, other]);
    expect(await storage.head(other)).toBeNull();
  });
});
