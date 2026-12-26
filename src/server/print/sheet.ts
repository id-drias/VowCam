import 'server-only';
import { PDFDocument, rgb } from 'pdf-lib';
import sharp from 'sharp';
import { LOGO_PARTS, LOGO_SIZE } from '@/lib/logo';
import { qrMatrix } from '@/lib/qr';
import { IDENTITY, multiply, rectPath, scale, transformPath, translate, type Matrix } from './geometry';
import type { TextBlock } from './text';

const MM_PER_INCH = 25.4;
const POINTS_PER_MM = 72 / MM_PER_INCH;
export const PRINT_DPI = 300;

interface Shape {
  path: string;
  fill: string;
}

type Align = 'start' | 'center';

interface Placement {
  x: number;
  /** Top of the block. */
  y: number;
  width: number;
  fill: string;
  align?: Align;
  /** Overrides the block's own direction, for a Latin line on an Arabic sign. */
  rightToLeft?: boolean;
}

/**
 * A page measured in millimetres that only knows filled outlines. The preview,
 * the PNG and the PDF are drawn from the same list, so they cannot disagree.
 */
export class Sheet {
  private readonly shapes: Shape[] = [];
  private transform: Matrix = IDENTITY;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  /** Draws everything in `draw` moved, turned or scaled by `matrix`. */
  async within(matrix: Matrix, draw: () => void | Promise<void>): Promise<void> {
    const outer = this.transform;
    this.transform = multiply(outer, matrix);
    await draw();
    this.transform = outer;
  }

  path(path: string, fill: string, matrix: Matrix = IDENTITY): void {
    this.shapes.push({ path: transformPath(path, multiply(this.transform, matrix)), fill });
  }

  rect(x: number, y: number, width: number, height: number, fill: string, radius = 0): void {
    this.path(rectPath(x, y, width, height, radius), fill);
  }

  dashes(x1: number, y1: number, x2: number, y2: number, fill: string, dash = 2, weight = 0.2): void {
    const length = Math.hypot(x2 - x1, y2 - y1);
    const horizontal = y1 === y2;
    for (let at = 0; at < length; at += dash * 2) {
      const size = Math.min(dash, length - at);
      if (horizontal) this.rect(x1 + at, y1 - weight / 2, size, weight, fill);
      else this.rect(x1 - weight / 2, y1 + at, weight, size, fill);
    }
  }

  /** Draws text that was measured with `fitText`. Right-to-left lines align to the right by themselves. */
  place(block: TextBlock, { x, y, width, fill, align = 'start', rightToLeft = block.rightToLeft }: Placement): void {
    block.lines.forEach((line, index) => {
      // Capitals reach about 78% of the type size, so this puts their tops on y.
      const baseline = y + block.size * 0.78 + index * block.lineHeight;
      const slack = width - line.width;
      const left = align === 'center' ? slack / 2 : rightToLeft ? slack : 0;
      this.path(line.path, fill, [1, 0, 0, 1, x + left, baseline]);
    });
  }

  /** Width of the empty border a QR of this size carries on each side. */
  quietZone(text: string, size: number): number {
    return (size / (qrMatrix(text).size + 8)) * 4;
  }

  /** The empty border to add on each side when the pattern alone is to be this wide. */
  quietZoneAround(text: string, pattern: number): number {
    return (pattern / qrMatrix(text).size) * 4;
  }

  /** A QR code with its quiet zone, always dark on light because some phones cannot read the reverse. */
  qr(text: string, x: number, y: number, size: number, { dark = '#0b1640', light = '#ffffff', radius = 0 } = {}): void {
    const matrix = qrMatrix(text);
    const square = size / (matrix.size + 8);
    this.rect(x, y, size, size, light, radius);
    this.path(absolute(matrix.path), dark, [square, 0, 0, square, x + square * 4, y + square * 4]);
  }

  /** Our logo. `mono` prints all of it in the one ink. */
  logo(x: number, y: number, width: number, { ink, mono = false }: { ink: string; mono?: boolean }): void {
    const matrix = multiply(translate(x, y), scale(width / LOGO_SIZE.width));
    for (const { path, color = ink } of LOGO_PARTS) this.path(path, mono ? ink : color, matrix);
  }

  toSvg(): string {
    const body = this.shapes.map(({ path, fill }) => `<path d="${path}" fill="${fill}"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.width}mm" height="${this.height}mm" viewBox="0 0 ${this.width} ${this.height}"><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`;
  }

  async toPng(dpi = PRINT_DPI): Promise<Buffer> {
    const pixels = (millimetres: number) => Math.round((millimetres / MM_PER_INCH) * dpi);
    // Rendering at the target density keeps edges sharp; resize only settles the last pixel.
    return sharp(Buffer.from(this.toSvg()), { density: dpi, limitInputPixels: false })
      .resize({ width: pixels(this.width), height: pixels(this.height), fit: 'fill' })
      .withDensity(dpi)
      .png({ compressionLevel: 8 })
      .toBuffer();
  }

  async toPdf(title: string): Promise<Uint8Array> {
    const document = await PDFDocument.create();
    document.setTitle(title);
    const page = document.addPage([this.width * POINTS_PER_MM, this.height * POINTS_PER_MM]);
    for (const { path, fill } of this.shapes) {
      page.drawSvgPath(path, { x: 0, y: page.getHeight(), scale: POINTS_PER_MM, color: pdfColor(fill) });
    }
    return document.save();
  }
}

/** The QR path uses relative steps for size on screen; the sheet wants absolute points. */
function absolute(path: string): string {
  return path.replace(/M(\d+) (\d+)h(\d+)v1h-\d+z/g, (_, x: string, y: string, width: string) => rectPath(+x, +y, +width, 1));
}

function pdfColor(hex: string) {
  const channel = (start: number) => parseInt(hex.slice(start, start + 2), 16) / 255;
  return rgb(channel(1), channel(3), channel(5));
}
