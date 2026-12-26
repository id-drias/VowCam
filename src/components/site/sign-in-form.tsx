'use client';

import { useState } from 'react';
import { Button, buttonClass } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/field';
import { authClient } from '@/lib/auth-client';

interface SignInFormProps {
  next: string;
  google: boolean;
  /** No email provider is configured, so the link is shown here instead. */
  showLink: boolean;
  initialError?: string;
}

type Stage = { name: 'form' } | { name: 'sending' } | { name: 'sent'; email: string; devLink: string | null };

export function SignInForm({ next, google, showLink, initialError }: SignInFormProps) {
  const [stage, setStage] = useState<Stage>({ name: 'form' });
  const [error, setError] = useState(initialError);
  /** A link that has run out must not lose where people were going. */
  const backHere = `/sign-in?next=${encodeURIComponent(next)}`;

  async function sendLink(formData: FormData) {
    const email = String(formData.get('email') ?? '').trim();
    setError(undefined);
    setStage({ name: 'sending' });
    const result = await authClient.signIn
      .magicLink({ email, callbackURL: next, errorCallbackURL: backHere })
      .catch(() => ({ error: { message: 'No connection. Check your internet and try again.' } }));
    if (result.error) {
      setStage({ name: 'form' });
      setError(result.error.message || 'That did not work. Check the address and try again.');
      return;
    }
    setStage({ name: 'sent', email, devLink: showLink ? await fetchDevLink(email) : null });
  }

  async function withGoogle() {
    setError(undefined);
    const result = await authClient.signIn.social({ provider: 'google', callbackURL: next, errorCallbackURL: backHere });
    if (result.error) setError('Google sign-in did not start. Try the email link instead.');
  }

  if (stage.name === 'sent') {
    return (
      <div role="status">
        <h1 className="font-display text-3xl">{stage.devLink ? 'Your link is ready' : 'Check your email'}</h1>
        {stage.devLink ? (
          <>
            <p className="mt-4">
              Email is not set up on this machine, so here is the link we would have sent to <strong>{stage.email}</strong>.
            </p>
            <a href={stage.devLink} className={buttonClass('primary', 'lg', 'mt-6 w-full')}>
              Open my sign-in link
            </a>
          </>
        ) : (
          <p className="mt-4 text-lg">
            We sent a sign-in link to <strong className="break-all">{stage.email}</strong>. It works once and expires in 15
            minutes.
          </p>
        )}
        <Button variant="quiet" className="mt-4" onClick={() => setStage({ name: 'form' })}>
          Use another address
        </Button>
      </div>
    );
  }

  return (
    <>
      <h1 className="font-display text-3xl">Sign in or sign up</h1>
      <p className="mt-3">We email you a link. There is no password to remember.</p>
      <form action={sendLink} className="mt-7">
        <Field label="Email" htmlFor="email" error={error}>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            className={inputClass}
            aria-describedby="email-note"
            aria-invalid={error ? true : undefined}
          />
        </Field>
        <Button type="submit" size="lg" className="mt-5 w-full" disabled={stage.name === 'sending'}>
          {stage.name === 'sending' ? 'Sending your link' : 'Email me a link'}
        </Button>
      </form>
      {google && (
        <>
          <p className="my-5 flex items-center gap-4 before:h-0.5 before:grow before:bg-tint-2 after:h-0.5 after:grow after:bg-tint-2">
            or
          </p>
          <Button variant="outline" size="lg" className="w-full" onClick={withGoogle}>
            Continue with Google
          </Button>
        </>
      )}
    </>
  );
}

async function fetchDevLink(email: string): Promise<string | null> {
  const response = await fetch('/api/dev/sign-in-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  if (!response.ok) return null;
  return ((await response.json()) as { url: string | null }).url;
}
