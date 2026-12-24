'use client';

import { useEffect } from 'react';
import { GuestMessage } from '@/components/guest/guest-message';
import type { ErrorPageProps } from '@/components/site/page-problem';
import { Button } from '@/components/ui/button';

export default function GuestError({ error, retry }: ErrorPageProps) {
  useEffect(() => console.error(error), [error]);
  return (
    <GuestMessage title="brokenTitle" text="brokenText">
      {(t) => (
        <Button size="lg" className="mt-6" onClick={retry}>
          {t.reopen}
        </Button>
      )}
    </GuestMessage>
  );
}
