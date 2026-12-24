'use client';

import { useEffect } from 'react';

/** Keeps the screen from going dark. Browsers drop the lock whenever the tab is hidden, so ask again on return. */
export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let stopped = false;
    const hold = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        lock = await navigator.wakeLock?.request('screen');
        if (stopped) void lock?.release();
      } catch {
        // Battery saver can refuse. The laptop's own settings decide then.
      }
    };
    void hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, []);
}
