import { devMailboxEnabled, latestSignInLink } from '@/server/email/dev-mailbox';

/** Local development only: hands the sign-in page the link it would have emailed. */
export async function POST(request: Request) {
  if (!devMailboxEnabled()) return new Response(null, { status: 404 });
  const { email } = (await request.json()) as { email?: unknown };
  return Response.json({ url: typeof email === 'string' ? latestSignInLink(email) : null });
}
