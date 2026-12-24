export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The part of the video frame that is visible in the viewfinder. The picture a
 * guest gets is exactly what they saw, whatever shape their sensor is.
 */
export function visibleCrop(video: { width: number; height: number }, finderAspect: number, zoom = 1): Crop {
  const videoAspect = video.width / video.height;
  const width = (videoAspect > finderAspect ? video.height * finderAspect : video.width) / zoom;
  const height = (videoAspect > finderAspect ? video.height : video.width / finderAspect) / zoom;
  return { x: (video.width - width) / 2, y: (video.height - height) / 2, width, height };
}

/** Scales down to `maxEdge` without ever enlarging, rounded to whole pixels. */
export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
