import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as health } from '@/app/api/health/route';
import { getDb, openDatabase } from '@/server/db';
import { WEBHOOK_EVENTS } from '@/server/payments';
import { checkDatabase, checkPayments, checkStorage } from '@/server/setup-check';
import { withTestApp } from '../helpers/app';

// Only exists while Next.js is answering a request.
vi.mock('next/server', async (original) => ({ ...(await original<object>()), connection: async () => {} }));

withTestApp();

const SITE = 'https://party.example';

describe('storage', () => {
  /** What the pretend bucket allows. */
  let rule: { origin: string | null; methods: string[]; keysWork: boolean };
  const files = new Map<string, string>();
  let bucket: Server;
  let driver: Parameters<typeof checkStorage>[0];

  beforeAll(async () => {
    bucket = createServer((request, response) => void answer(request, response));
    await new Promise<void>((resolve) => bucket.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(bucket.address() as AddressInfo).port}`;
    driver = {
      signUpload: async ({ key, contentType }) => ({ url: `${url}/${key}`, method: 'PUT', headers: { 'Content-Type': contentType } }),
      signDownload: async (key) => `${url}/${key}`,
      remove: async (keys) => keys.forEach((key) => files.delete(`/${key}`)),
    };
  });
  afterAll(() => new Promise((resolve) => bucket.close(resolve)));
  beforeEach(() => {
    rule = { origin: SITE, methods: ['PUT', 'GET'], keysWork: true };
  });

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const method = request.method === 'OPTIONS' ? request.headers['access-control-request-method']! : request.method!;
    const allowed = request.headers.origin === rule.origin && rule.methods.includes(method);
    if (allowed) response.setHeader('Access-Control-Allow-Origin', rule.origin!);
    if (request.method === 'OPTIONS') return response.writeHead(allowed ? 200 : 403).end();
    if (!rule.keysWork) return response.writeHead(403).end('<Error><Message>The key does not exist</Message></Error>');
    if (request.method === 'GET') return response.end(files.get(request.url!));
    let body = '';
    for await (const chunk of request) body += String(chunk);
    files.set(request.url!, body);
    response.end();
  }

  it('passes with the rule from the README, and cleans up after itself', async () => {
    await expect(checkStorage(driver, SITE)).resolves.toContain(SITE);
    expect(files.size).toBe(0);
  });

  it('names the missing CORS rule', async () => {
    rule.origin = null;
    await expect(checkStorage(driver, SITE)).rejects.toThrow('phones cannot upload');
    expect(files.size).toBe(0);
  });

  it('notices when saving photos would fail', async () => {
    rule.methods = ['PUT'];
    await expect(checkStorage(driver, SITE)).rejects.toThrow('allow GET');
  });

  it('passes on why the keys were refused', async () => {
    rule.keysWork = false;
    await expect(checkStorage(driver, SITE)).rejects.toThrow('403: The key does not exist');
  });
});

describe('payments', () => {
  const URL = `${SITE}/api/stripe/webhook`;
  const stripeWith = (endpoints: object[]) =>
    ({ webhookEndpoints: { list: async () => ({ data: endpoints }) } }) as unknown as Parameters<typeof checkPayments>[0];
  const endpoint = { url: URL, status: 'enabled', livemode: true, enabled_events: [...WEBHOOK_EVENTS] as string[] };

  it('is happy with the events we listen to, or with all of them', async () => {
    await expect(checkPayments(stripeWith([endpoint]), URL)).resolves.toContain('live mode');
    await expect(checkPayments(stripeWith([{ ...endpoint, enabled_events: ['*'], livemode: false }]), URL)).resolves.toContain('test mode');
  });

  it('says what is missing', async () => {
    await expect(checkPayments(stripeWith([{ ...endpoint, url: 'https://old.example' }]), URL)).rejects.toThrow('no webhook for');
    await expect(checkPayments(stripeWith([{ ...endpoint, status: 'disabled' }]), URL)).rejects.toThrow('switched off');
    const without = { ...endpoint, enabled_events: WEBHOOK_EVENTS.filter((event) => event !== 'charge.refunded') };
    await expect(checkPayments(stripeWith([without]), URL)).rejects.toThrow('missing these events: charge.refunded');
  });
});

describe('database', () => {
  it('is up to date after the migrations', async () => {
    await expect(checkDatabase(await getDb())).resolves.toContain('up to date');
  });

  it('asks for the migrations when they have not run', async () => {
    const empty = await openDatabase({ kind: 'embedded', dir: 'memory://' });
    await expect(checkDatabase(empty.db)).rejects.toThrow('npm run db:migrate');
    await empty.close();
  });

  it('the health address follows the database', async () => {
    expect((await health()).status).toBe(200);
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.spyOn(await getDb(), 'execute').mockImplementationOnce(() => {
      throw new Error('connection refused');
    });
    expect((await health()).status).toBe(503);
    expect((await health()).status).toBe(200);
  });
});
