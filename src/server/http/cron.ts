import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';
import { config } from '@/server/env';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Lets only our own scheduler in. Returns the answer for everyone else. */
export function refuseStrangers(request: Request): Response | null {
  // Read first: touching the request keeps Next.js from running this during the build.
  const sent = request.headers.get('authorization') ?? '';
  const { cronSecret } = config();
  if (!cronSecret) return Response.json({ error: 'Set CRON_SECRET to use this.' }, { status: 503 });
  return timingSafeEqual(digest(sent), digest(`Bearer ${cronSecret}`)) ? null : new Response(null, { status: 401 });
}
