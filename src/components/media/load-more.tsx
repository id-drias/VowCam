'use client';

import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';

/** Loads the next page by itself shortly before you reach the end. The button is there for everyone else. */
export function LoadMore({ label, loading, onLoad }: { label: string; loading: boolean; onLoad: () => void }) {
  const spot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = spot.current;
    if (!element || loading) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && onLoad(), { rootMargin: '1200px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [loading, onLoad]);
  return (
    <div ref={spot} className="mt-8 flex justify-center">
      <Button variant="outline" onClick={onLoad} disabled={loading}>
        {label}
      </Button>
    </div>
  );
}
