'use client';

import { PageProblem, type ErrorPageProps } from '@/components/site/page-problem';

/** Keeps the dashboard's header, so a host can still get to their other events. */
export default function DashboardError(props: ErrorPageProps) {
  return <PageProblem {...props} />;
}
