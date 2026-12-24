/** Segments of a digital watch digit: a top, b/c right, d bottom, e/f left, g middle. */
const DIGITS: Record<string, string> = {
  0: 'abcdef',
  1: 'bc',
  2: 'abged',
  3: 'abgcd',
  4: 'fgbc',
  5: 'afgcd',
  6: 'afgedc',
  7: 'abc',
  8: 'abcdefg',
  9: 'abcdfg',
};

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** "2027-06-12" becomes "'27 6 12", the way compact cameras printed it. */
export function stampText(eventDate: string): string {
  const [year, month, day] = eventDate.split('-');
  return `'${year!.slice(2)} ${Number(month)} ${Number(day)}`;
}

/** The date as one SVG path in the bottom-right corner of a picture. `size` is the height of a digit. */
export function dateStampPath(text: string, width: number, height: number): { path: string; size: number } {
  const size = Math.min(width, height) * 0.042;
  const glyph = size * 0.56;
  const thickness = size * 0.135;
  const gap = size * 0.2;
  const advance = (char: string) => (char === ' ' ? glyph * 0.75 : char === "'" ? glyph * 0.4 : glyph + gap);
  const total = [...text].reduce((sum, char) => sum + advance(char), -gap);

  let x = width - size * 1.5 - total;
  const y = height - size * 2.3;
  let path = '';
  for (const char of text) {
    if (char === "'") path += polygon([[x, y], [x + thickness, y], [x + thickness, y + size * 0.28], [x, y + size * 0.28]]);
    for (const segment of DIGITS[char] ?? '') path += segmentPath(segment, x, y, glyph, size, thickness);
    x += advance(char);
  }
  return { path, size };
}

/** Burns the date into the picture in glowing orange segments. */
export function drawDateStamp(ctx: Context2D, text: string, width: number, height: number): void {
  const { path, size } = dateStampPath(text, width, height);
  const shape = new Path2D(path);
  ctx.save();
  // A faint burn first keeps the digits readable on a white dress or a bright sky.
  ctx.fillStyle = 'rgba(70, 16, 0, 0.55)';
  ctx.shadowColor = 'rgba(70, 16, 0, 0.8)';
  ctx.shadowBlur = size * 0.3;
  ctx.fill(shape);

  ctx.fillStyle = '#ff8a2b';
  ctx.shadowColor = 'rgba(255, 70, 0, 0.9)';
  ctx.shadowBlur = size * 0.42;
  ctx.fill(shape);
  ctx.restore();
}

type Point = [number, number];

const polygon = (points: Point[]) => `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;

/** One bar of a digit, pointed at both ends. `w` and `h` are the digit's size, `t` the bar's thickness. */
function segmentPath(segment: string, x: number, y: number, w: number, h: number, t: number): string {
  const half = t / 2;
  const middle = h / 2;
  const inset = t * 0.62;
  const horizontal = (at: number) =>
    polygon([
      [x + inset, y + at],
      [x + inset + half, y + at - half],
      [x + w - inset - half, y + at - half],
      [x + w - inset, y + at],
      [x + w - inset - half, y + at + half],
      [x + inset + half, y + at + half],
    ]);
  const vertical = (centre: number, top: number, bottom: number) =>
    polygon([
      [centre, y + top + inset],
      [centre + half, y + top + inset + half],
      [centre + half, y + bottom - inset - half],
      [centre, y + bottom - inset],
      [centre - half, y + bottom - inset - half],
      [centre - half, y + top + inset + half],
    ]);
  const bars: Record<string, () => string> = {
    a: () => horizontal(half),
    g: () => horizontal(middle),
    d: () => horizontal(h - half),
    f: () => vertical(x + half, 0, middle),
    e: () => vertical(x + half, middle, h),
    b: () => vertical(x + w - half, 0, middle),
    c: () => vertical(x + w - half, middle, h),
  };
  return bars[segment]?.() ?? '';
}
