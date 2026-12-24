import type { FilmLook } from '@/lib/event-rules';

type Curve = (value: number) => number;

interface Stock {
  /** Rows mix red, green and blue into each output channel. */
  matrix: readonly [number, number, number, number, number, number, number, number, number];
  red: Curve;
  green: Curve;
  blue: Curve;
  saturation: number;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** An S-shaped contrast curve that leaves black, middle grey and white where they are. */
const contrast = (amount: number): Curve => (x) => {
  const centred = x - 0.5;
  return clamp(0.5 + centred * (1 + amount) - 4 * amount * centred ** 3);
};
/** Film never reaches pure black or pure white: squeeze the range between the two. */
const range = (floor: number, ceiling: number): Curve => (x) => floor + x * (ceiling - floor);
const gamma = (power: number): Curve => (x) => x ** power;
const chain = (...curves: Curve[]): Curve => (x) => curves.reduce((value, curve) => curve(value), x);

const STOCKS: Record<Exclude<FilmLook, 'clean'>, Stock> = {
  // Consumer colour negative on a sunny shelf: lifted blacks, amber highlights, olive greens.
  golden: {
    matrix: [1.05, 0.03, -0.04, 0.04, 0.98, -0.02, 0.0, 0.08, 0.86],
    red: chain(gamma(0.9), contrast(0.16), range(0.05, 1)),
    green: chain(gamma(0.96), contrast(0.16), range(0.045, 0.975)),
    blue: chain(gamma(1.02), contrast(0.1), range(0.085, 0.87)),
    saturation: 1.12,
  },
  // High-speed film and a direct flash: hard contrast, teal shadows, hot skin.
  party: {
    matrix: [1.08, -0.02, -0.03, -0.02, 1.04, 0.0, 0.0, 0.05, 1.0],
    red: chain(gamma(0.96), contrast(0.42), range(0.015, 1)),
    green: chain(gamma(0.95), contrast(0.36), range(0.035, 1)),
    blue: chain(gamma(0.97), contrast(0.28), range(0.075, 0.95)),
    saturation: 1.18,
  },
  mono: {
    matrix: [0.36, 0.5, 0.14, 0.36, 0.5, 0.14, 0.36, 0.5, 0.14],
    red: chain(contrast(0.4), range(0.03, 0.985)),
    green: chain(contrast(0.4), range(0.03, 0.98)),
    blue: chain(contrast(0.4), range(0.035, 0.965)),
    saturation: 1,
  },
};

const tables = new Map<FilmLook, [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray]>();

function tablesFor(look: Exclude<FilmLook, 'clean'>) {
  let found = tables.get(look);
  if (!found) {
    const build = (curve: Curve) => Uint8ClampedArray.from({ length: 256 }, (_, i) => clamp(curve(i / 255)) * 255);
    const stock = STOCKS[look];
    found = [build(stock.red), build(stock.green), build(stock.blue)];
    tables.set(look, found);
  }
  return found;
}

/** Colour-grades RGBA pixels in place. Pure arithmetic, so it runs in a worker, a page or a test. */
export function gradePixels(data: Uint8ClampedArray, look: FilmLook): void {
  if (look === 'clean') return;
  const { matrix: m, saturation } = STOCKS[look];
  const [red, green, blue] = tablesFor(look);
  const keep = 1 - saturation;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const grey = (0.299 * r + 0.587 * g + 0.114 * b) * keep;
    const r1 = r * saturation + grey;
    const g1 = g * saturation + grey;
    const b1 = b * saturation + grey;
    const r2 = m[0] * r1 + m[1] * g1 + m[2] * b1;
    const g2 = m[3] * r1 + m[4] * g1 + m[5] * b1;
    const b2 = m[6] * r1 + m[7] * g1 + m[8] * b1;
    data[i] = red[r2 < 0 ? 0 : r2 > 255 ? 255 : r2 | 0]!;
    data[i + 1] = green[g2 < 0 ? 0 : g2 > 255 ? 255 : g2 | 0]!;
    data[i + 2] = blue[b2 < 0 ? 0 : b2 > 255 ? 255 : b2 | 0]!;
  }
}
