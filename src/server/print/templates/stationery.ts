import 'server-only';
import { LOGO_GOLD, LOGO_SIZE } from '@/lib/logo';
import { PAPERS } from '@/lib/signs';
import { translate } from '../geometry';
import type { Sheet } from '../sheet';
import { fitText, readsRightToLeft, setLine } from '../text';
import { measureSteps, placeSteps, typedAddress, type SignContent, type SignTemplate } from './shared';

/*
 * The cards the website shows, with the event's own code. Like there, every size is a share of the card's width, so
 * change components/card/TableCard.tsx and WelcomeSign.tsx on the website along with these.
 */

const SLATE = '#223632';
const CREAM = '#faf9f5';

type Background = 'color' | 'white';

/** Printed on white in a single ink, or on cream with gold. */
const inks = (background: Background) =>
  background === 'white' ? { paper: '#ffffff', accent: SLATE, mono: true } : { paper: CREAM, accent: LOGO_GOLD, mono: false };

const SQUARES = {
  table: { size: 120, columns: 1, rows: 2 },
  place: { size: 80, columns: 2, rows: 3 },
} as const;
const GAP = 7;

export const squareCards = (format: keyof typeof SQUARES, background: Background): SignTemplate => ({
  async draw(sheet, content) {
    const { size, columns, rows } = SQUARES[format];
    const step = size + GAP;
    const left = (sheet.width - columns * step + GAP) / 2;
    const top = (sheet.height - rows * step + GAP) / 2;
    for (let card = 0; card < columns * rows; card++) {
      await sheet.within(translate(left + (card % columns) * step, top + Math.floor(card / columns) * step), async () => {
        cropMarks(sheet, size);
        await drawSquare(sheet, content, size, background);
      });
    }
  },
});

/** Short lines outside each corner that show where to cut. */
function cropMarks(sheet: Sheet, size: number): void {
  const [from, length, weight] = [1.8, 3.2, 0.15];
  for (const x of [0, size]) {
    for (const y of [0, size]) {
      sheet.rect(x === 0 ? -from - length : size + from, y - weight / 2, length, weight, SLATE);
      sheet.rect(x - weight / 2, y === 0 ? -from - length : size + from, weight, length, SLATE);
    }
  }
}

async function drawSquare(sheet: Sheet, content: SignContent, size: number, background: Background): Promise<void> {
  const { paper, accent, mono } = inks(background);
  const share = (percent: number) => (size * percent) / 100;
  const { rightToLeft } = content;
  const [margin, inner, code] = [share(9), share(82), share(37)];
  const bottom = size - margin;

  sheet.rect(0, 0, size, size, paper);
  frame(sheet, size, size, share(3.6), share(0.28), accent);
  const codeTop = await drawCode(sheet, content, { x: rightToLeft ? margin : size - margin - code, bottom, size: code, paper, textSize: share(2.3) });
  await drawNames(sheet, content.title, { x: margin, y: margin + share(2), width: inner, height: codeTop - margin - share(5), size: share(18), accent, rightToLeft });

  const width = inner - code - share(4);
  const x = rightToLeft ? size - margin - width : margin;
  let y = bottom;
  if (content.credit) y = drawLogo(sheet, { x, bottom, width, logo: share(25), rightToLeft, mono }) - share(3.4);
  const invite = await fitText(atMostLines(content.invite, 5), { font: 'instrument', maxWidth: width, maxSize: share(3.1), maxLines: 5, leading: 1.45 });
  sheet.place(invite, { x, y: y - invite.height, width, fill: SLATE, rightToLeft });
  if (invite.height) y -= invite.height + share(3.9);
  const date = await fitText(content.date, { font: 'forum', maxWidth: width, maxSize: share(4.9), maxLines: 1 });
  sheet.place(date, { x, y: y - date.height, width, fill: SLATE, rightToLeft });
}

/** A full page for the entrance. */
export const welcomeSign = (background: Background): SignTemplate => ({
  async draw(sheet, content) {
    const { width: page, height } = sheet;
    // US Letter is wider and shorter than A4: sizes follow A4, so nothing runs into anything else.
    const share = (percent: number) => (Math.min(page, (height * PAPERS.a4.width) / PAPERS.a4.height) * percent) / 100;
    const { paper, accent, mono } = inks(background);
    const { rightToLeft } = content;
    const [margin, code] = [share(9), share(38)];
    const inner = page - margin * 2;
    const bottom = height - margin;

    sheet.rect(0, 0, page, height, paper);
    frame(sheet, page, height, share(3.4), share(0.2), accent);

    const names = await fitText(content.title, { font: 'forum', maxWidth: inner, maxSize: share(9), maxLines: 2, leading: readsRightToLeft(content.title) ? ARABIC_LEADING : 1.05 });
    let y = margin + share(1);
    sheet.place(names, { x: margin, y, width: inner, fill: SLATE, rightToLeft });
    y += names.height + share(readsRightToLeft(content.title) ? 4 : 1.6);
    const date = await fitText(content.date, { font: 'forum', maxWidth: inner, maxSize: share(3.4), maxLines: 1 });
    sheet.place(date, { x: margin, y, width: inner, fill: SLATE, rightToLeft });
    y += date.height;

    const codeTop = await drawCode(sheet, content, {
      x: rightToLeft ? margin : page - margin - code,
      bottom,
      size: code,
      paper,
      textSize: share(1.7),
    });

    const width = inner - code - share(5);
    const x = rightToLeft ? page - margin - width : margin;
    let end = bottom;
    if (content.credit) end = drawLogo(sheet, { x, bottom, width, logo: share(20), rightToLeft, mono }) - share(3.4);
    const steps = await measureSteps(content.steps, { width, size: share(2.7), font: 'instrument', numberFont: 'forum' });
    end -= steps.height;
    placeSteps(sheet, steps, { x, y: end, width, fill: SLATE, numberFill: accent });

    // The invitation sits halfway between the date and whatever comes first below it.
    const message = await fitText(content.message, {
      font: 'instrumentBold',
      maxWidth: share(76),
      maxSize: share(8.6),
      maxLines: 3,
      leading: readsRightToLeft(content.message) ? ARABIC_LEADING : 1.02,
      saveLines: true,
      tracking: -0.05,
    });
    const room = Math.min(end, codeTop) - y;
    sheet.place(message, { x: margin, y: y + (room - message.height) / 2, width: inner, fill: SLATE, rightToLeft });
  },
});

function frame(sheet: Sheet, width: number, height: number, inset: number, weight: number, fill: string): void {
  sheet.rect(inset, inset, width - inset * 2, weight, fill);
  sheet.rect(inset, height - inset - weight, width - inset * 2, weight, fill);
  sheet.rect(inset, inset, weight, height - inset * 2, fill);
  sheet.rect(width - inset - weight, inset, weight, height - inset * 2, fill);
}

interface CodePlacement {
  x: number;
  bottom: number;
  /** Width of the pattern itself, without its quiet zone. */
  size: number;
  paper: string;
  textSize: number;
}

/** Smaller than this, a printed link is a grey line. Then the code speaks for itself. */
const SMALLEST_TYPE = 1.5;

/** The code, with the link to type above it. Returns where the two of them start. */
async function drawCode(sheet: Sheet, content: SignContent, { x, bottom, size, paper, textSize }: CodePlacement): Promise<number> {
  const quiet = sheet.quietZoneAround(content.qrText, size);
  sheet.qr(content.qrText, x - quiet, bottom - size - quiet, size + quiet * 2, { dark: SLATE, light: paper });
  const setAddress = (text: string) => fitText(text, { font: 'instrument', maxWidth: size, maxSize: textSize, maxLines: 3, leading: 1.4 });
  const typed = typedAddress(content);
  let address = await setAddress(typed);
  // A long link goes on two lines before it gets too small to read.
  if (address.size < textSize * 0.8) address = await setAddress(typed.replace('/e/', '/e/\n'));
  if (address.size < SMALLEST_TYPE) return bottom - size - quiet;
  const top = bottom - size - quiet - address.height;
  sheet.place(address, { x, y: top, width: size, fill: SLATE, align: 'center' });
  return top;
}

interface LogoPlacement {
  x: number;
  bottom: number;
  width: number;
  logo: number;
  rightToLeft: boolean;
  mono: boolean;
}

/** Lines the camera up with the text and with the foot of the code. Returns where the logo starts. */
function drawLogo(sheet: Sheet, { x, bottom, width, logo, rightToLeft, mono }: LogoPlacement): number {
  // The drawing has empty space around it: 14 units on the left and 14 below.
  const unit = logo / LOGO_SIZE.width;
  const y = bottom - (LOGO_SIZE.height - 14) * unit;
  sheet.logo(rightToLeft ? x + width - logo : x - 14 * unit, y, logo, { ink: SLATE, mono });
  return y;
}

interface NamePlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  size: number;
  accent: string;
  rightToLeft: boolean;
}

/** Runs the last lines together when a host typed more of them than fit; fitText never does, and would shrink to nothing. */
function atMostLines(text: string, most: number): string {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  return [...lines.slice(0, most - 1), lines.slice(most - 1).join(' ')].join('\n');
}

/** Arabic letters reach further up and down, so large lines need more air. */
const ARABIC_LEADING = 1.25;

/** "Nora & Sami" on two lines with a gold "&". Other titles, and names with many more words after them, simply wrap. */
async function drawNames(sheet: Sheet, title: string, { x, y, width, height, size: maxSize, accent, rightToLeft }: NamePlacement): Promise<void> {
  const ownDirection = readsRightToLeft(title);
  const [leading, tracking] = [ownDirection ? ARABIC_LEADING : 0.94, -0.015];
  const [, one, two] = title.match(/^(.+?) & (.+)$/s) ?? [];
  const set = (text: string) => setLine(text, 'forum', 1, ownDirection, tracking);
  const [first, and, second] = await Promise.all([set(one ?? ''), set('&\u00a0'), set(two ?? '')]);
  const size = one && two ? Math.min(maxSize, height / (1 + leading), width / Math.max(first.width, and.width + second.width)) : 0;

  // One, two or three lines, whichever prints larger.
  const wrapped = await Promise.all(
    [1, 2, 3].map((maxLines) =>
      fitText(title, { font: 'forum', maxWidth: width, maxSize: Math.min(maxSize, height / (1 + (maxLines - 1) * leading)), maxLines, leading, tracking }),
    ),
  );
  const largest = wrapped.reduce((best, option) => (option.size > best.size * 1.02 ? option : best));
  if (size < largest.size * 0.8) {
    sheet.place(largest, { x, y, width, fill: SLATE, rightToLeft });
    return;
  }

  const put = (path: string, at: number, baseline: number, fill: string) => sheet.path(path, fill, [size, 0, 0, size, at, baseline]);
  const start = (lineWidth: number) => (rightToLeft ? x + width - lineWidth * size : x);
  const baseline = y + size * 0.78;
  put(first.path, start(first.width), baseline, SLATE);
  const at = start(and.width + second.width);
  put(and.path, ownDirection ? at + second.width * size : at, baseline + size * leading, accent);
  put(second.path, ownDirection ? at : at + and.width * size, baseline + size * leading, SLATE);
}
