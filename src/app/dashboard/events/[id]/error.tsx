'use client';

import { PageProblem, type ErrorPageProps } from '@/components/site/page-problem';

/** Keeps the event's tabs, so one broken page does not take the others with it. */
export default function EventError(props: ErrorPageProps) {
  return <PageProblem {...props} />;
}
