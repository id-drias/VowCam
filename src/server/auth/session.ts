import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getAuth } from './index';

export interface Host {
  id: string;
  name: string;
  email: string;
}

/** The signed-in host, read once per request. */
export const getHost = cache(async (): Promise<Host | null> => {
  // Sessions expire by the clock, so this can only ever run for a real request.
  await connection();
  const requestHeaders = await headers();
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: requestHeaders });
  return session ? { id: session.user.id, name: session.user.name, email: session.user.email } : null;
});

/** Sends anyone who is not signed in to the sign-in page, and back to `returnTo` afterwards. */
export async function requireHost(returnTo?: string): Promise<Host> {
  const host = await getHost();
  if (!host) redirect(returnTo ? `/sign-in?next=${encodeURIComponent(returnTo)}` : '/sign-in');
  return host;
}
