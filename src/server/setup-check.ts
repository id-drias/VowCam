import 'server-only';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import type Stripe from 'stripe';
import { MIGRATIONS_DIR, type Database } from '@/server/db';
import { WEBHOOK_EVENTS } from '@/server/payments';
import type { StorageDriver } from '@/server/storage';

/**
 * The checks behind `npm run check:setup`. Each one uses a service the way the
 * app does and returns what it found, or throws what to do about it.
 */
export class SetupProblem extends Error {}

export async function checkDatabase(db: Database): Promise<string> {
  const journal = JSON.parse(await readFile(path.join(MIGRATIONS_DIR, 'meta', '_journal.json'), 'utf8')) as {
    entries: unknown[];
  };
  const { rows: tables } = await db.execute(sql`select to_regclass('drizzle.__drizzle_migrations') is not null as ready`);
  let applied = 0;
  if (tables[0]?.ready) {
    const { rows } = await db.execute(sql`select count(*)::int as count from drizzle.__drizzle_migrations`);
    applied = Number(rows[0]?.count);
  }
  if (applied < journal.entries.length) {
    throw new SetupProblem('Connected, but the tables are missing or out of date. Run: npm run db:migrate');
  }
  return 'connected, tables up to date';
}

type Bucket = Pick<StorageDriver, 'signUpload' | 'signDownload' | 'remove'>;

/** Sends, reads back and deletes a small file, with the questions a browser on `site` would ask first. */
export async function checkStorage(storage: Bucket, site: string): Promise<string> {
  const key = `setup-check/${randomUUID()}.txt`;
  const file = new TextEncoder().encode('Written by npm run check:setup. Safe to delete.');
  const target = await storage.signUpload({ key, contentType: 'text/plain', contentLength: file.byteLength });
  try {
    const sent = await fetch(target.url, { method: 'PUT', headers: { ...target.headers, Origin: site }, body: file });
    if (!sent.ok) throw new SetupProblem(`An upload was refused with ${sent.status}: ${summary(await sent.text())}`);

    const asked = await fetch(target.url, {
      method: 'OPTIONS',
      headers: {
        Origin: site,
        'Access-Control-Request-Method': 'PUT',
        'Access-Control-Request-Headers': 'content-type',
      },
    });
    if (!asked.ok || !allows(asked, site)) {
      throw new SetupProblem(`The keys work, but phones cannot upload from ${site}. Add the CORS rule from the README to the bucket.`);
    }

    const got = await fetch(await storage.signDownload(key), { headers: { Origin: site } });
    if (!got.ok) throw new SetupProblem(`Uploading works, but reading a file back was refused with ${got.status}.`);
    if (!allows(got, site)) {
      throw new SetupProblem(`Phones can upload but not save photos. The CORS rule also has to allow GET from ${site}.`);
    }
  } finally {
    await storage.remove([key]).catch(() => {});
  }
  return `uploads, downloads and the CORS rule work for ${site}`;
}

function allows(response: Response, site: string): boolean {
  const origin = response.headers.get('access-control-allow-origin');
  return origin === '*' || origin === site;
}

/** Storage services answer with a page of XML. The message inside is the useful part. */
function summary(body: string): string {
  return (/<Message>([^<]*)<\/Message>/.exec(body)?.[1] ?? body).trim().slice(0, 200) || 'no reason given';
}

export async function checkPayments(stripe: Pick<Stripe, 'webhookEndpoints'>, webhookUrl: string): Promise<string> {
  const { data } = await stripe.webhookEndpoints.list({ limit: 100 });
  const endpoint = data.find((candidate) => candidate.url === webhookUrl);
  if (!endpoint) {
    throw new SetupProblem(
      `The key works, but Stripe has no webhook for ${webhookUrl}. Without it, hosts who close the tab after paying do not get their pass.`,
    );
  }
  if (endpoint.status !== 'enabled') throw new SetupProblem(`The webhook for ${webhookUrl} is switched off in Stripe.`);
  const missing = WEBHOOK_EVENTS.filter(
    (event) => !endpoint.enabled_events.includes(event) && !endpoint.enabled_events.includes('*'),
  );
  if (missing.length > 0) throw new SetupProblem(`The webhook is missing these events: ${missing.join(', ')}`);
  return endpoint.livemode ? 'live mode, webhook in place' : 'test mode, webhook in place. No real cards are charged yet';
}
