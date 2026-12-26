import { isUuid } from '@/server/events/queries';
import { enterAsGuest } from '@/server/guest/access';
import { completeUpload } from '@/server/guest/uploads';
import { guestError, guestJson } from '@/server/http/responses';

/** Step 2: the phone says the file is there, and the server checks before showing it to anyone. */
export async function POST(request: Request, context: RouteContext<'/api/e/[slug]/uploads/[mediaId]/complete'>) {
  const { slug, mediaId } = await context.params;
  const access = await enterAsGuest(request, slug);
  if (access.denied) return access.denied;
  if (!isUuid(mediaId)) return guestError('not_found');

  const result = await completeUpload(access.event, access.guest, mediaId);
  return result.ok ? guestJson({ mediaId: result.mediaId }) : guestError(result.code);
}
