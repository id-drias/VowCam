import { getEventBySlug } from '@/server/events/queries';
import { keyRefused, tryKey } from '@/server/guest/access';
import { guestError, guestJson } from '@/server/http/responses';

/** Checks a code typed by hand. */
export async function POST(request: Request, context: RouteContext<'/api/e/[slug]/check-code'>) {
  const { slug } = await context.params;
  const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
  const event = await getEventBySlug(slug);
  if (!event) return guestError('not_found');
  const check = await tryKey(event, body?.code, request.headers);
  return check.opens ? guestJson({ ok: true }) : keyRefused(check);
}
