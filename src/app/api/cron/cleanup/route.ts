import { createHash, timingSafeEqual } from 'node:crypto';
import { cleanUp } from '@/server/cleanup';
import { config } from '@/server/env';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Called once a day by a scheduler. vercel.json sets that up on Vercel; anywhere else a cron job with curl will do. */
export async function GET(request: Request) {
  // Read first: touching the request keeps Next.js from running this during the build.
  const sent = request.headers.get('authorization') ?? '';
  const { cronSecret } = config();
  if (!cronSecret) return Response.json({ error: 'Set CRON_SECRET to use this.' }, { status: 503 });
  if (!timingSafeEqual(digest(sent), digest(`Bearer ${cronSecret}`))) return new Response(null, { status: 401 });
  return Response.json(await cleanUp());
}
