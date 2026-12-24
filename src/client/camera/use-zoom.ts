'use client';

import { useCallback, useRef, useState, type TouchEvent } from 'react';
import type { Camera } from './use-camera';

const MAX_DIGITAL = 4;

export interface Zoom {
  level: number;
  /** The part done by enlarging the picture, when the phone has no zoom of its own. */
  digital: number;
  max: number;
  set: (level: number) => void;
  pinch: { onTouchStart: (event: TouchEvent) => void; onTouchMove: (event: TouchEvent) => void; onTouchEnd: () => void };
}

/** Pinch or tap to zoom: the lens does it where it can, cropping does the rest. */
export function useZoom(camera: Camera): Zoom {
  const [level, setLevel] = useState(1);
  const pinch = useRef<{ distance: number; level: number } | null>(null);
  const { zoomRange, setHardwareZoom } = camera;
  const max = zoomRange ? Math.min(zoomRange.max, 8) : MAX_DIGITAL;

  const set = useCallback(
    (next: number) => {
      const clamped = Math.min(max, Math.max(1, next));
      setLevel(clamped);
      if (zoomRange) setHardwareZoom(Math.max(zoomRange.min, clamped));
    },
    [max, setHardwareZoom, zoomRange],
  );

  const spread = (event: TouchEvent) => {
    const [a, b] = [event.touches[0], event.touches[1]];
    return a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
  };

  return {
    level,
    digital: zoomRange ? 1 : level,
    max,
    set,
    pinch: {
      onTouchStart: (event) => {
        if (event.touches.length === 2) pinch.current = { distance: spread(event), level };
      },
      onTouchMove: (event) => {
        if (event.touches.length === 2 && pinch.current) set(pinch.current.level * (spread(event) / pinch.current.distance));
      },
      onTouchEnd: () => {
        pinch.current = null;
      },
    },
  };
}
