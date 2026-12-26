import { enterAsHost, tooMany } from '@/server/http/host-api';
import { streamZip } from '@/server/media/export';
import { listParts, takePart } from '@/server/media/export-parts';
import { safeFileName } from '@/server/media/names';
import { contentDisposition } from '@/server/storage/disposition';

/** Large albums take a while to stream. Serverless hosts cut requests off at this many seconds. */
export const maxDuration = 300;

export interface ExportPlan {
  files: number;
  bytes: number;
  /** `given`: handed out before, so its files will not change. */
  parts: { number: number; files: number; bytes: number; given: boolean }[];
}

/** Without `part`: what there is to download. With `part=1`, `part=2` and so on: that ZIP. */
export async function GET(request: Request, context: RouteContext<'/api/host/events/[id]/export'>) {
  const access = await enterAsHost((await context.params).id);
  if (access.denied) return access.denied;
  const { event } = access;
  const refused = await tooMany(`export:${event.id}`, 120, 10 * 60);
  if (refused) return refused;

  const wanted = new URL(request.url).searchParams.get('part');
  if (wanted === null) {
    const sizes = (await listParts(event)).map(({ number, files, given }) => ({
      number,
      files: files.length,
      bytes: files.reduce((sum, file) => sum + file.size, 0),
      given,
    }));
    const plan: ExportPlan = {
      files: sizes.reduce((sum, part) => sum + part.files, 0),
      bytes: sizes.reduce((sum, part) => sum + part.bytes, 0),
      parts: sizes,
    };
    return Response.json(plan, { headers: { 'Cache-Control': 'no-store' } });
  }

  const part = await takePart(event, Number(wanted));
  if (!part) return new Response('There is nothing to download yet.', { status: 404 });
  const { stream, length } = streamZip(part.files);
  const suffix = part.isOnly ? '' : ` (part ${wanted})`;
  return new Response(stream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Length': String(length),
      'Content-Disposition': contentDisposition(`${safeFileName(event.title, 'Photos')}${suffix}.zip`),
      'Cache-Control': 'no-store',
    },
  });
}
