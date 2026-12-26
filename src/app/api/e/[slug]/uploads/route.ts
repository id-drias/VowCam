import { tellFull } from '@/server/events/notices';
import { enterAsGuest } from '@/server/guest/access';
import { reserveUpload, uploadRequestSchema } from '@/server/guest/uploads';
import { guestError, guestJson } from '@/server/http/responses';
import { rateLimit } from '@/server/rate-limit';

/** Step 1 of an upload: book a place and get links to send the file to. */
export async function POST(request: Request, context: RouteContext<'/api/e/[slug]/uploads'>) {
  const access = await enterAsGuest(request, (await context.params).slug);
  if (access.denied) return access.denied;

  const { allowed, retryAfterSeconds } = await rateLimit(`upload:${access.guest.id}`, 240, 60);
  if (!allowed) return guestError('too_many_requests', {}, { 'Retry-After': String(retryAfterSeconds) });

  const body = uploadRequestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return guestError('invalid_request');

  const result = await reserveUpload(access.event, access.guest, body.data);
  if (!result.ok) {
    await tellFull(access.event, result.code);
    return guestError(result.code);
  }
  return guestJson({
    mediaId: result.mediaId,
    done: result.done,
    shotsUsed: result.shotsUsed,
    targets: result.targets,
  });
}
