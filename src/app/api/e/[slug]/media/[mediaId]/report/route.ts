import { isRevealed } from '@/lib/event-rules';
import { isUuid } from '@/server/events/queries';
import { enterEvent } from '@/server/guest/access';
import { clientNetwork, guestError, guestJson } from '@/server/http/responses';
import { reportMedia, reportSchema } from '@/server/media/reports';
import { rateLimit } from '@/server/rate-limit';

const HOUR_S = 60 * 60;

/** "Report this photo": open to everyone who can see the album, also without having joined. */
export async function POST(request: Request, context: RouteContext<'/api/e/[slug]/media/[mediaId]/report'>) {
  const { slug, mediaId } = await context.params;
  const access = await enterEvent(request, slug);
  if (access.denied) return access.denied;
  const { event, guest } = access;
  if (!isRevealed(event)) return guestError('locked');
  const body = reportSchema.safeParse(await request.json().catch(() => null));
  if (!body.success || !isUuid(mediaId)) return guestError('invalid_request');

  const phone = guest?.id ?? clientNetwork(request.headers);
  for (const [what, limit] of [[`report:${event.id}:${phone}`, 10], [`report-event:${event.id}`, 60]] as const) {
    const { allowed, retryAfterSeconds } = await rateLimit(what, limit, HOUR_S);
    if (!allowed) return guestError('too_many_requests', {}, { 'Retry-After': String(retryAfterSeconds) });
  }
  return (await reportMedia(event, mediaId, body.data, phone)) ? guestJson({ ok: true }) : guestError('not_found');
}
