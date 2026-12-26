import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import bidiFactory from 'bidi-js';
import { multiply, scale, transformPath, translate } from './geometry';

/** Fonts on signs. Each Latin face has an Arabic partner with a similar voice. */
const FILES = {
  display: 'SpecialGothicExpandedOne_400Regular.ttf',
  sans: 'SpecialGothic_400Regular.ttf',
  sansBold: 'SpecialGothic_600SemiBold.ttf',
  serif: 'CormorantGaramond_500Medium.ttf',
  serifItalic: 'CormorantGaramond_500Medium_Italic.ttf',
  light: 'Jost_300Light.ttf',
  regular: 'Jost_400Regular.ttf',
  arabicSerif: 'Amiri_400Regular.ttf',
  arabicSans: 'IBMPlexSansArabic_400Regular.ttf',
  arabicBold: 'IBMPlexSansArabic_700Bold.ttf',
  forum: 'Forum_400Regular.ttf',
  forumExtended: 'ForumExtended_400Regular.ttf',
  instrument: 'InstrumentSans_Variable.ttf',
  instrumentBold: 'InstrumentSans_Variable.ttf',
} as const;

export type FontName = keyof typeof FILES;

/** For files that hold every weight. */
const WEIGHTS: Partial<Record<FontName, number>> = { instrumentBold: 600 };

/** Tried in order for letters the chosen face does not have. Jost covers Cyrillic. */
const FALLBACKS: Partial<Record<FontName, FontName[]>> = {
  display: ['arabicBold', 'regular'],
  sans: ['arabicSans', 'regular'],
  sansBold: ['arabicBold', 'regular'],
  serif: ['arabicSerif', 'regular'],
  serifItalic: ['arabicSerif', 'regular'],
  light: ['arabicSans', 'regular'],
  regular: ['arabicSans'],
  forum: ['forumExtended', 'arabicSerif', 'regular'],
  instrument: ['sans', 'arabicSans', 'regular'],
  instrumentBold: ['sansBold', 'arabicBold', 'regular'],
};

type HarfBuzz = typeof import('harfbuzzjs');

interface LoadedFont {
  font: InstanceType<HarfBuzz['Font']>;
  unitsPerEm: number;
  covers: Set<number>;
}

const loaded = new Map<FontName, Promise<LoadedFont>>();
let engine: Promise<HarfBuzz> | undefined;

function loadFont(name: FontName): Promise<LoadedFont> {
  let font = loaded.get(name);
  if (!font) {
    font = (async () => {
      const hb = await (engine ??= import('harfbuzzjs'));
      // The fonts are listed in next.config.ts, so the build does not have to guess which files this reads.
      const file = path.join(/* turbopackIgnore: true */ process.cwd(), 'assets', 'fonts', FILES[name]);
      const bytes = await readFile(/* turbopackIgnore: true */ file);
      const face = new hb.Face(new hb.Blob(new Uint8Array(bytes).buffer));
      const font = new hb.Font(face);
      const weight = WEIGHTS[name];
      if (weight) font.setVariations([new hb.Variation('wght', weight)]);
      return { font, unitsPerEm: face.upem, covers: new Set(face.collectUnicodes()) };
    })();
    loaded.set(name, font);
  }
  return font;
}

export interface Line {
  /** Outlines with the baseline at y = 0 and the left edge at x = 0, in the same units as the size. */
  path: string;
  width: number;
}

const bidi = bidiFactory();

/** The first letter with a direction decides, as it does in a text editor. */
export function readsRightToLeft(text: string): boolean {
  return (bidi.getEmbeddingLevels(text).paragraphs[0]?.level ?? 0) % 2 === 1;
}

interface Run {
  text: string;
  level: number;
  font: LoadedFont;
}

/**
 * Sets one line of text in any mix of scripts: bidirectional order, joined Arabic
 * letters, kerning, and a fallback face for letters the main one lacks.
 */
export async function setLine(text: string, fontName: FontName, size: number, rightToLeft: boolean, tracking = 0): Promise<Line> {
  const hb = await (engine ??= import('harfbuzzjs'));
  const fonts = await Promise.all([fontName, ...(FALLBACKS[fontName] ?? [])].map(loadFont));
  const { levels } = bidi.getEmbeddingLevels(text, rightToLeft ? 'rtl' : 'ltr');

  const runs: Run[] = [];
  for (let index = 0; index < text.length; ) {
    const codePoint = text.codePointAt(index)!;
    const char = String.fromCodePoint(codePoint);
    const level = levels[index]!;
    const previous = runs.at(-1);
    // Spaces and marks stay with the word before them instead of switching fonts.
    const neutral = /^[\s\p{M}\p{P}]$/u.test(char) && previous?.font.covers.has(codePoint);
    const font = neutral ? previous!.font : fonts.find((candidate) => candidate.covers.has(codePoint));
    if (font) {
      if (previous && previous.level === level && previous.font === font) previous.text += char;
      else runs.push({ text: char, level, font });
    }
    index += char.length;
  }

  let x = 0;
  let outline = '';
  for (const run of visualOrder(runs)) {
    const buffer = new hb.Buffer();
    buffer.addText(run.text);
    buffer.guessSegmentProperties();
    buffer.setDirection(run.level % 2 ? hb.Direction.RTL : hb.Direction.LTR);
    hb.shape(run.font.font, buffer);
    const unit = size / run.font.unitsPerEm;
    const positions = buffer.getGlyphPositions();
    for (const [index, { codepoint: glyph }] of buffer.getGlyphInfos().entries()) {
      const { xAdvance, xOffset, yOffset } = positions[index]!;
      const place = multiply(translate(x + xOffset * unit, -yOffset * unit), scale(unit, -unit));
      outline += transformPath(run.font.font.glyphToPath(glyph), place);
      // Arabic letters hold hands, so they are never pulled together or apart.
      x += xAdvance * unit + (run.level % 2 ? 0 : tracking * size);
    }
  }
  return { path: outline, width: x };
}

/** Rule L2 of the Unicode bidirectional algorithm: flip every stretch at each level, deepest first. */
function visualOrder(runs: Run[]): Run[] {
  const ordered = [...runs];
  const deepest = Math.max(0, ...runs.map((run) => run.level));
  for (let level = deepest; level > 0; level--) {
    for (let start = 0; start < ordered.length; start++) {
      if (ordered[start]!.level < level) continue;
      let end = start;
      while (end < ordered.length && ordered[end]!.level >= level) end++;
      ordered.splice(start, end - start, ...ordered.slice(start, end).reverse());
      start = end;
    }
  }
  return ordered;
}

export interface TextBlock {
  lines: Line[];
  size: number;
  lineHeight: number;
  height: number;
  rightToLeft: boolean;
}

export interface FitOptions {
  font: FontName;
  maxWidth: number;
  maxSize: number;
  maxLines: number;
  leading?: number;
  /** For headings: rather two lines at a slightly smaller size than three big ones. */
  saveLines?: boolean;
  /** Extra space after every letter, as a share of the size. Negative for large type. */
  tracking?: number;
}

const SHRINK_STEP = 0.94;
/** How much of its size a heading may give up to save a line. */
const SMALLEST_HEADING = 0.7;

/** Wraps text at the largest size that fits the width and the number of lines. */
export async function fitText(
  text: string,
  { font, maxWidth, maxSize, maxLines, leading = 1.15, saveLines = false, tracking = 0 }: FitOptions,
): Promise<TextBlock> {
  const paragraphs = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const rightToLeft = paragraphs.some(readsRightToLeft);
  let best: { lines: Line[]; size: number } | null = null;
  let largest = 0;

  for (let size = maxSize; ; size *= SHRINK_STEP) {
    const lines = (await Promise.all(paragraphs.map((paragraph) => wrap(paragraph, font, size, maxWidth, tracking)))).flat();
    const fits = lines.length <= maxLines && lines.every((line) => line.width <= maxWidth);
    const isLastResort = !best && size < maxSize * 0.12;
    if ((fits && (!best || lines.length < best.lines.length)) || isLastResort) {
      best = { lines, size };
      largest ||= size;
    }
    if (best && (!saveLines || best.lines.length <= paragraphs.length || size * SHRINK_STEP < largest * SMALLEST_HEADING)) break;
  }

  const { lines, size } = best;
  const lineHeight = size * leading;
  return { lines, size, lineHeight, height: lines.length === 0 ? 0 : (lines.length - 1) * lineHeight + size, rightToLeft };
}

async function wrap(text: string, font: FontName, size: number, maxWidth: number, tracking: number): Promise<Line[]> {
  // A wrapped line keeps the direction of its paragraph, even if only a year is left on it.
  const rightToLeft = readsRightToLeft(text);
  const lines: Line[] = [];
  let current = '';
  let line: Line | null = null;
  // An ampersand moves to the next line with the name after it, never dangles at the end of one.
  for (const word of text.replace(/([&+]) +/g, '$1\u00a0').split(/[ \t]+/)) {
    const candidate = current ? `${current} ${word}` : word;
    const next = await setLine(candidate, font, size, rightToLeft, tracking);
    if (line && next.width > maxWidth) {
      lines.push(line);
      current = word;
      line = await setLine(word, font, size, rightToLeft, tracking);
    } else {
      current = candidate;
      line = next;
    }
  }
  return line ? [...lines, line] : lines;
}
