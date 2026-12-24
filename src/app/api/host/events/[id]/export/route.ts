import { enterAsHost } from '@/server/http/host-api';
import { planExport, readCleanSizes, splitIntoParts, streamZip } from '@/server/media/export';
import { safeFileName } from '@/server/media/names';
import { listForExport } from '@/server/media/queries';
import { contentDisposition } from '@/server/storage/disposition';

/** Large albums take a while to stream. Serverless hosts cut requests off at this many seconds. */
export const maxDuration = 300;

export interface ExportPlan {
  files: number;
  bytes: number;
  parts: { files: number; bytes: number }[];
}

/** Without `part`: what there is to download. With `part=1`, `part=2` and so on: that ZIP. */
export async function GET(request: Request, context: RouteContext<'/api/host/events/[id]/export'>) {
  const access = await enterAsHost((await context.params).id);
  if (access.denied) return access.denied;
  const { event } = access;

  const rows = await listForExport(event.id);
  const parts = splitIntoParts(planExport(event, rows, await readCleanSizes(rows)));
  const wanted = new URL(request.url).searchParams.get('part');
  if (wanted === null) {
    const sizes = parts.map((files) => ({ files: files.length, bytes: files.reduce((sum, file) => sum + file.size, 0) }));
    const plan: ExportPlan = {
      files: sizes.reduce((sum, part) => sum + part.files, 0),
      bytes: sizes.reduce((sum, part) => sum + part.bytes, 0),
      parts: sizes,
    };
    return Response.json(plan, { headers: { 'Cache-Control': 'no-store' } });
  }

  const files = parts[Number(wanted) - 1];
  if (!files) return new Response('There is nothing to download yet.', { status: 404 });
  const { stream, length } = streamZip(files);
  const suffix = parts.length > 1 ? ` (${wanted} of ${parts.length})` : '';
  return new Response(stream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Length': String(length),
      'Content-Disposition': contentDisposition(`${safeFileName(event.title, 'Photos')}${suffix}.zip`),
      'Cache-Control': 'no-store',
    },
  });
}
