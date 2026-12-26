import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { SignInForm } from '@/components/site/sign-in-form';
import { TicketPage } from '@/components/site/ticket';
import { safePath } from '@/lib/safe-path';
import { getHost } from '@/server/auth/session';
import { devMailboxEnabled } from '@/server/email/dev-mailbox';
import { config } from '@/server/env';

export const metadata: Metadata = { title: 'Sign in' };

const ERRORS: Record<string, string> = {
  INVALID_TOKEN: 'That link was already used or has expired. Ask for a new one.',
  EXPIRED_TOKEN: 'That link has expired. Ask for a new one.',
};

export default function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  return (
    <TicketPage>
      <Suspense fallback={<div className="h-72" />}>
        <SignIn searchParams={searchParams} />
      </Suspense>
    </TicketPage>
  );
}

async function SignIn({ searchParams }: Pick<PageProps<'/sign-in'>, 'searchParams'>) {
  const { next, error } = await searchParams;
  const destination = safePath(typeof next === 'string' ? next : null);
  if (await getHost()) redirect(destination);
  return (
    <SignInForm
      // Somewhere else to go means another link: "Check your email" would be about the old one.
      key={destination}
      next={destination}
      google={config().google !== null}
      showLink={devMailboxEnabled()}
      initialError={typeof error === 'string' ? (ERRORS[error] ?? 'Sign-in did not finish. Try again.') : undefined}
    />
  );
}
