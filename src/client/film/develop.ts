import type { FilmLook } from '@/lib/event-rules';
import { drawDateStamp } from './date-stamp';
import { gradePixels } from './grade';

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type CanvasFactory = (width: number, height: number) => AnyCanvas;

export interface DevelopOptions {
  look: FilmLook;
  /** Text for the corner, or null for no date. */
  stamp: string | null;
  /** The same seed always gives the same grain and the same (rare) light leak. */
  seed: number;
}

export function context2d(canvas: AnyCanvas): Context2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Context2D | null;
  if (!ctx) throw new Error('This browser cannot draw on a canvas.');
  return ctx;
}

export function randomFrom(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 2246822519) ^ Math.imul(state ^ (state >>> 13), 3266489917)) >>> 0;
    state = (state + 0x6d2b79f5) >>> 0;
    return state / 4294967296;
  };
}

const STRENGTH: Record<Exclude<FilmLook, 'clean'>, { grain: number; glow: number; glowColor: string; vignette: number; leak: number }> = {
  golden: { grain: 0.2, glow: 0.3, glowColor: '#ff8a3c', vignette: 0.3, leak: 0.14 },
  party: { grain: 0.28, glow: 0.4, glowColor: '#ff6a3a', vignette: 0.48, leak: 0.1 },
  mono: { grain: 0.32, glow: 0.22, glowColor: '#ffffff', vignette: 0.4, leak: 0 },
};

/** Turns a clean frame into a print: grade, glow, vignette, grain, the odd light leak, and the date. */
export function develop(canvas: AnyCanvas, options: DevelopOptions, makeCanvas: CanvasFactory): void {
  const ctx = context2d(canvas);
  const { width, height } = canvas;

  if (options.look !== 'clean') {
    const strength = STRENGTH[options.look];
    const random = randomFrom(options.seed);
    const pixels = ctx.getImageData(0, 0, width, height);
    gradePixels(pixels.data, options.look);
    ctx.putImageData(pixels, 0, 0);

    addGlow(ctx, canvas, strength.glow, strength.glowColor, makeCanvas);
    addVignette(ctx, width, height, strength.vignette);
    if (random() < strength.leak) addLightLeak(ctx, width, height, random);
    addGrain(ctx, width, height, strength.grain, random, makeCanvas);
  }
  if (options.stamp) drawDateStamp(ctx, options.stamp, width, height);
}

/** Highlights bleed into the film base: a tiny bright-only copy, stretched back over the picture. */
function addGlow(ctx: Context2D, source: AnyCanvas, amount: number, color: string, makeCanvas: CanvasFactory): void {
  const { width, height } = source;
  const w = Math.max(8, Math.round(width / 28));
  const h = Math.max(8, Math.round(height / 28));
  const small = makeCanvas(w, h);
  const smallCtx = context2d(small);
  smallCtx.drawImage(source, 0, 0, w, h);
  const pixels = smallCtx.getImageData(0, 0, w, h);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const light = Math.max(data[i]!, data[i + 1]!, data[i + 2]!);
    const keep = Math.max(0, (light - 190) / 65);
    data[i] = data[i]! * keep;
    data[i + 1] = data[i + 1]! * keep;
    data[i + 2] = data[i + 2]! * keep;
  }
  smallCtx.putImageData(pixels, 0, 0);
  smallCtx.globalCompositeOperation = 'multiply';
  smallCtx.fillStyle = color;
  smallCtx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = amount;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const spread = width * 0.012;
  ctx.drawImage(small, -spread, -spread, width + spread * 2, height + spread * 2);
  ctx.restore();
}

function addVignette(ctx: Context2D, width: number, height: number, amount: number): void {
  const reach = Math.hypot(width, height) / 2;
  const gradient = ctx.createRadialGradient(width / 2, height / 2, reach * 0.42, width / 2, height / 2, reach);
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(0.6, `rgba(8,4,16,${amount * 0.35})`);
  gradient.addColorStop(1, `rgba(8,4,16,${amount})`);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function addLightLeak(ctx: Context2D, width: number, height: number, random: () => number): void {
  const fromLeft = random() < 0.5;
  const x = fromLeft ? 0 : width;
  const y = height * (0.15 + random() * 0.7);
  const reach = width * (0.45 + random() * 0.35);
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, reach);
  gradient.addColorStop(0, 'rgba(255,170,70,0.85)');
  gradient.addColorStop(0.35, 'rgba(255,90,30,0.5)');
  gradient.addColorStop(1, 'rgba(255,40,0,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

const GRAIN_TILE = 256;

function addGrain(ctx: Context2D, width: number, height: number, amount: number, random: () => number, makeCanvas: CanvasFactory): void {
  const tile = makeCanvas(GRAIN_TILE, GRAIN_TILE);
  const tileCtx = context2d(tile);
  const pixels = tileCtx.createImageData(GRAIN_TILE, GRAIN_TILE);
  for (let i = 0; i < pixels.data.length; i += 4) {
    // Two throws of the dice pile up around the middle, like real grain.
    const value = 128 + (random() + random() - 1) * 150;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
    pixels.data[i + 3] = 255;
  }
  tileCtx.putImageData(pixels, 0, 0);

  // Grain stays the same size relative to the picture, whatever the phone's resolution.
  const size = GRAIN_TILE * Math.max(1, Math.max(width, height) / 1500);
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = amount;
  const startX = -random() * size;
  const startY = -random() * size;
  for (let y = startY; y < height; y += size) {
    for (let x = startX; x < width; x += size) ctx.drawImage(tile, x, y, size, size);
  }
  ctx.restore();
}
