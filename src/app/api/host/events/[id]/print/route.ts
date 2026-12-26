import { z } from 'zod';
import { PAPERS, SIGN_STYLES, SIGN_TEXT_LIMITS } from '@/lib/signs';
import { getAppUrl } from '@/server/app-url';
import { enterAsHost, tooMany } from '@/server/http/host-api';
import { safeFileName } from '@/server/media/names';
import { drawQrOnly, drawSign } from '@/server/print';
import { contentDisposition } from '@/server/storage/disposition';

const querySchema = z.object({
  format: z.enum(['svg', 'png', 'pdf']).default('svg'),
  style: z.enum([...SIGN_STYLES.map((style) => style.id), 'qr'] as const).default('table'),
  paper: z.enum(Object.keys(PAPERS) as [keyof typeof PAPERS]).default('a4'),
  background: z.enum(['color', 'white']).default('color'),
  title: z.string().max(SIGN_TEXT_LIMITS.title).default(''),
  date: z.string().max(SIGN_TEXT_LIMITS.date).default(''),
  invite: z.string().max(SIGN_TEXT_LIMITS.invite).default(''),
  message: z.string().max(SIGN_TEXT_LIMITS.message).default(''),
  steps: z.string().max(SIGN_TEXT_LIMITS.steps).default(''),
  codeLabel: z.string().max(SIGN_TEXT_LIMITS.codeLabel).default('Code'),
  download: z.string().optional(),
});

const TYPES = { svg: 'image/svg+xml', png: 'image/png', pdf: 'application/pdf' } as const;

/** Draws a sign. The studio's preview is the same file the host downloads, only smaller. */
export async function GET(request: Request, context: RouteContext<'/api/host/events/[id]/print'>) {
  const access = await enterAsHost((await context.params).id);
  if (access.denied) return access.denied;
  const { event } = access;
  const refused = await tooMany(`print:${event.id}`, 240, 60);
  if (refused) return refused;
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return Response.json({ error: 'invalid_request' }, { status: 400 });

  const { format, style, download, ...rest } = query.data;
  const appUrl = await getAppUrl();
  const sheet = style === 'qr' ? drawQrOnly(event, appUrl) : await drawSign(event, appUrl, { ...rest, style });
  const body =
    format === 'svg'
      ? sheet.toSvg()
      : new Uint8Array(format === 'png' ? await sheet.toPng(style === 'qr' ? 600 : undefined) : await sheet.toPdf(event.title));

  const headers = new Headers({ 'Content-Type': TYPES[format], 'Cache-Control': 'private, no-store' });
  if (download) {
    const label = style === 'qr' ? 'QR code' : SIGN_STYLES.find((option) => option.id === style)!.name;
    headers.set('Content-Disposition', contentDisposition(`${safeFileName(event.title, 'Event')} ${label}.${format}`));
  }
  return new Response(body, { headers });
}
