'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { BRAND } from '@/lib/brand';

export interface ErrorPageProps {
  error: unknown;
  retry: () => void;
}

/** The number that finds this error in the server's log. */
const reference = (error: unknown) => (error instanceof Error && 'digest' in error ? String(error.digest) : null);

/** Shown in place of a page that failed to load. */
export function PageProblem({ error, retry }: ErrorPageProps) {
  useEffect(() => console.error(error), [error]);
  const number = reference(error);
  return (
    <div role="alert" className="max-w-xl">
      <h1 className="font-display text-3xl leading-tight sm:text-4xl">This page did not load</h1>
      <p className="mt-4 text-lg">
        Nothing is lost. Try again in a moment. If it keeps happening, write to{' '}
        <a href={`mailto:${BRAND.supportEmail}`} className="font-semibold text-blue underline underline-offset-2">
          {BRAND.supportEmail}
        </a>
        {number && <> and mention number {number}</>}.
      </p>
      <Button size="lg" className="mt-7" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}
