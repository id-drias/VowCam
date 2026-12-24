import { sql } from 'drizzle-orm';
import { connection } from 'next/server';
import { getDb } from '@/server/db';

/** For uptime monitors. Pages start sending before they know whether the database answers; this waits to find out. */
export async function GET() {
  await connection();
  const headers = { 'Cache-Control': 'no-store' };
  try {
    await (await getDb()).execute(sql`select 1`);
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    console.error('[health]', error);
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
