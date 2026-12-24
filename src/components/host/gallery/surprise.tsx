'use client';

import type { ReactNode } from 'react';
import { useSetting } from '@/client/use-setting';
import { Button } from '@/components/ui/button';

interface SurpriseProps {
  eventId: string;
  count: number;
  /** When the photos develop, in words. */
  when: string;
  children: ReactNode;
}

/** Many hosts want to be surprised with everyone else, so before the reveal they have to ask to look. */
export function Surprise({ eventId, count, when, children }: SurpriseProps) {
  const [peeked, setPeeked] = useSetting(`peek-${eventId}`, false);
  if (peeked) return children;
  return (
    <div className="on-amber bg-amber px-6 py-10 sm:px-10">
      <h2 className="max-w-xl font-display text-2xl leading-tight sm:text-3xl">
        {count === 1 ? '1 photo is' : `${count.toLocaleString('en')} photos are`} developing
      </h2>
      <p className="mt-3 max-w-xl text-lg">
        You can wait and see them with everyone else, {when}. Or look now: your guests will not know, and the countdown keeps running.
      </p>
      <Button variant="outline" size="lg" className="mt-6" onClick={() => setPeeked(true)}>
        Show me now
      </Button>
    </div>
  );
}
