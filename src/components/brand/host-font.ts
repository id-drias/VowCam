import { preload } from 'react-dom';

/**
 * For the frames of the hosts' pages. Not for the root layout or the "not found" page: every page carries those two,
 * and a guest on bad signal should not wait for a font the camera never uses.
 */
export function preloadHostFont(): void {
  preload('/fonts/instrument-sans-latin.woff2', { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
}
