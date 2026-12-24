import 'server-only';
import { multiply, rotate, translate } from '../geometry';
import type { Sheet } from '../sheet';
import { fitText } from '../text';
import { measureSteps, placeSteps, typedAddress, type SignContent, type SignTemplate } from './shared';

const INK = '#13235b';
const SOFT = '#4a5a8f';

/** One sheet folded across the middle: the top half is printed upside down so both sides read upright. */
export const tentTemplate: SignTemplate = {
  async draw(sheet, content) {
    const { width, height } = sheet;
    const face = height / 2;
    await sheet.within(translate(0, face), () => drawFace(sheet, content, width, face));
    await sheet.within(multiply(translate(width, face), rotate(180)), () => drawFace(sheet, content, width, face));
    sheet.dashes(0, face, 9, face, SOFT, 1.5);
    sheet.dashes(width - 9, face, width, face, SOFT, 1.5);
  },
};

async function drawFace(sheet: Sheet, content: SignContent, width: number, height: number): Promise<void> {
  const margin = 16;
  const qrSize = Math.min(68, height - margin * 2 - 14);
  const column = width - margin * 3 - qrSize;
  const { rightToLeft } = content;
  const textX = rightToLeft ? margin * 2 + qrSize : margin;
  const qrX = rightToLeft ? margin : width - margin - qrSize;

  const title = await fitText(content.title, { font: 'serif', maxWidth: column, maxSize: 19, maxLines: 3, leading: 0.98, saveLines: true });
  const message = await fitText(content.message, { font: 'serifItalic', maxWidth: column, maxSize: 7.4, maxLines: 2 });
  const steps = await measureSteps(content.steps, { width: column, size: 4.3, font: 'regular', numberFont: 'regular' });
  const gaps = { title: 6, message: 8.5 };
  const total = title.height + gaps.title + message.height + gaps.message + steps.height;

  let y = (height - total) / 2;
  sheet.place(title, { x: textX, y, width: column, fill: INK, rightToLeft });
  y += title.height + gaps.title;
  sheet.place(message, { x: textX, y, width: column, fill: INK, rightToLeft });
  y += message.height + gaps.message;
  placeSteps(sheet, steps, { x: textX, y, width: column, fill: INK, numberFill: SOFT });

  const address = await fitText(typedAddress(content), { font: 'regular', maxWidth: qrSize, maxSize: 3.5, maxLines: 3, leading: 1.4 });
  const qrY = (height - qrSize - 4 - address.height) / 2;
  sheet.rect(qrX, qrY - 2.4, qrSize, 2.4, content.accent);
  sheet.qr(content.qrText, qrX, qrY, qrSize);
  sheet.place(address, { x: qrX, y: qrY + qrSize + 1.5, width: qrSize, fill: SOFT, align: 'center' });

  if (content.credit) {
    const credit = await fitText(content.credit, { font: 'regular', maxWidth: column, maxSize: 2.6, maxLines: 1 });
    sheet.place(credit, { x: textX, y: height - 9, width: column, fill: SOFT, rightToLeft });
  }
}
