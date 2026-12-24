'use client';

import { PageProblem, type ErrorPageProps } from '@/components/site/page-problem';

export default function SiteError(props: ErrorPageProps) {
  return (
    <main className="mx-auto max-w-7xl px-5 py-16 sm:px-8">
      <PageProblem {...props} />
    </main>
  );
}
