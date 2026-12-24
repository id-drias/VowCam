'use client';

import { useEffect, useState } from 'react';

const TYPING_PAUSE = 250;

interface Preview {
  /** What is on screen. The last good picture stays until the next one is ready. */
  src: string | null;
  isStale: boolean;
  failed: boolean;
  retry: () => void;
}

/** Loads a picture that changes as someone types, without flickering in between. */
export function usePreview(url: string): Preview {
  const [shown, setShown] = useState<{ url: string; src: string } | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`The preview answered ${response.status}`);
        const src = URL.createObjectURL(await response.blob());
        setShown({ url, src });
        setFailedUrl(null);
      } catch {
        if (!controller.signal.aborted) setFailedUrl(url);
      }
    }, TYPING_PAUSE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, attempt]);

  useEffect(() => {
    if (shown) return () => URL.revokeObjectURL(shown.src);
  }, [shown]);

  return {
    src: shown?.src ?? null,
    isStale: shown?.url !== url,
    failed: failedUrl === url,
    retry: () => {
      setFailedUrl(null);
      setAttempt((current) => current + 1);
    },
  };
}
