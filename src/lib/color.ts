export interface SleeveColor {
  name: string;
  value: string;
}

/** Cardboard colours a host can pick for their camera. The colour picker accepts any other. */
export const SLEEVE_COLORS: readonly SleeveColor[] = [
  { name: 'Tomato', value: '#d93a24' },
  { name: 'Tangerine', value: '#f2811d' },
  { name: 'Sunflower', value: '#f6bd27' },
  { name: 'Clover', value: '#1a7d44' },
  { name: 'Lagoon', value: '#0c7f8b' },
  { name: 'Cobalt', value: '#0f5bd7' },
  { name: 'Grape', value: '#6c3fc5' },
  { name: 'Peony', value: '#ee72a4' },
];

export const DEFAULT_SLEEVE = '#0f5bd7';

export function isHexColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const INK = '#13235b';
const WHITE = '#ffffff';
const BLACK = '#000000';
const READABLE = 4.5;

/** Ink or white, whichever reads better. Mid-tones that defeat both get black, which always passes AA there. */
export function textOn(background: string): string {
  const best = contrast(background, WHITE) >= contrast(background, INK) ? WHITE : INK;
  return contrast(background, best) >= READABLE ? best : BLACK;
}
