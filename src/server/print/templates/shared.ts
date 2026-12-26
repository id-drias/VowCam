import 'server-only';
import type { Sheet } from '../sheet';
import { fitText, type FontName, type TextBlock } from '../text';

export interface SignContent {
  title: string;
  date: string;
  invite: string;
  message: string;
  steps: string[];
  /** Full link with the code, for the QR. */
  qrText: string;
  /** Short link people can type. */
  displayUrl: string;
  /** null when the event has no code. */
  code: string | null;
  codeLabel: string;
  accent: string;
  onAccent: string;
  /** Small line at the foot, or null when the pass removes it. */
  credit: string | null;
  /** Mirrors the layout for Arabic signs. */
  rightToLeft: boolean;
}

export interface SignTemplate {
  draw(sheet: Sheet, content: SignContent): Promise<void>;
}

/** Where to go without a working camera app: the link, and the code if there is one. */
export function typedAddress({ displayUrl, code, codeLabel }: SignContent): string {
  return code ? `${displayUrl}\n${codeLabel} ${code}` : displayUrl;
}

interface StepStyle {
  width: number;
  size: number;
  font: FontName;
  numberFont: FontName;
}

export interface MeasuredSteps {
  height: number;
  rows: { number: TextBlock; text: TextBlock; y: number }[];
  gutter: number;
  rightToLeft: boolean;
}

/** Numbered instructions, measured before drawing so a layout can centre them. */
export async function measureSteps(steps: string[], { width, size, font, numberFont }: StepStyle): Promise<MeasuredSteps> {
  const gutter = size * 1.7;
  const fitStep = (step: string, maxSize: number) =>
    fitText(step, { font, maxWidth: width - gutter, maxSize, maxLines: 2, leading: 1.25 });
  // The longest step sets the size for all of them.
  const shared = Math.min(size, ...(await Promise.all(steps.map((step) => fitStep(step, size)))).map((block) => block.size));

  const rows: MeasuredSteps['rows'] = [];
  let y = 0;
  for (const [index, step] of steps.entries()) {
    const text = await fitStep(step, shared);
    const number = await fitText(String(index + 1), { font: numberFont, maxWidth: gutter, maxSize: shared, maxLines: 1 });
    rows.push({ number, text, y });
    y += text.height + size * 0.75;
  }
  return { rows, gutter, height: Math.max(0, y - size * 0.75), rightToLeft: rows.some((row) => row.text.rightToLeft) };
}

interface StepPlacement {
  x: number;
  y: number;
  width: number;
  fill: string;
  numberFill: string;
}

export function placeSteps(sheet: Sheet, steps: MeasuredSteps, { x, y, width, fill, numberFill }: StepPlacement): void {
  for (const row of steps.rows) {
    const textWidth = width - steps.gutter;
    const numberWidth = row.number.lines[0]?.width ?? 0;
    const numberX = steps.rightToLeft ? x + width - numberWidth : x;
    sheet.place(row.number, { x: numberX, y: y + row.y, width: numberWidth, fill: numberFill });
    sheet.place(row.text, { x: steps.rightToLeft ? x : x + steps.gutter, y: y + row.y, width: textWidth, fill });
  }
}
