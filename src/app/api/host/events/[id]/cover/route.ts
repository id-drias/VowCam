import { revalidatePath } from 'next/cache';
import { MAX_COVER_BYTES } from '@/lib/media-rules';
import { removeCover, setCover } from '@/server/events/cover';
import { enterAsHost } from '@/server/http/host-api';

export async function PUT(request: Request, context: RouteContext<'/api/host/events/[id]/cover'>) {
  const access = await enterAsHost((await context.params).id);
  if (access.denied) return access.denied;
  if (Number(request.headers.get('content-length') ?? 0) > MAX_COVER_BYTES) return Response.json({ error: 'too_big' }, { status: 413 });

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_COVER_BYTES) return Response.json({ error: 'too_big' }, { status: 413 });
  const url = await setCover(access.event, bytes);
  if (!url) return Response.json({ error: 'bad_file' }, { status: 422 });
  revalidatePath('/dashboard', 'layout');
  return Response.json({ url });
}

export async function DELETE(_request: Request, context: RouteContext<'/api/host/events/[id]/cover'>) {
  const access = await enterAsHost((await context.params).id);
  if (access.denied) return access.denied;
  await removeCover(access.event);
  revalidatePath('/dashboard', 'layout');
  return Response.json({ url: null });
}
