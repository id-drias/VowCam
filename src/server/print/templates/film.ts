import 'server-only';
import { multiply, rotate, translate } from '../geometry';
import type { Sheet } from '../sheet';
import { fitText } from '../text';
import { measureSteps, placeSteps, typedAddress, type SignContent, type SignTemplate } from './shared';

const FILM = '#1c1310';
const AMBER = '#f0a428';
const PALE = '#fdf1da';
const CUT = '#8b93ab';

/** Four postcards per sheet, each a strip of developed film with the QR code as the picture. */
export const filmTemplate: SignTemplate = {
  async draw(sheet, content) {
    const { width, height } = sheet;
    const [cardWidth, cardHeight] = [width / 2, height / 2];
    for (const [column, row] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      await sheet.within(translate(column * cardWidth, row * cardHeight), () => drawCard(sheet, content, cardWidth, cardHeight));
    }
    sheet.dashes(width / 2, 0, width / 2, height, CUT, 1.5, 0.15);
    sheet.dashes(0, height / 2, width, height / 2, CUT, 1.5, 0.15);
  },
};

async function drawCard(sheet: Sheet, content: SignContent, width: number, height: number): Promise<void> {
  const inset = 5;
  const edge = 17;
  sheet.rect(inset, inset, width - inset * 2, height - inset * 2, FILM);

  const pitch = 7.4;
  const holes = Math.floor((height - inset * 2 - 3) / pitch);
  const first = (height - holes * pitch + pitch - 4.6) / 2;
  for (let i = 0; i < holes; i++) {
    for (const x of [inset + 3.2, width - inset - 3.2 - 3.6]) sheet.rect(x, first + i * pitch, 3.6, 4.6, '#ffffff', 0.9);
  }

  const inner = width - edge * 2;
  const { rightToLeft } = content;
  const qrSize = Math.min(inner, height * 0.46);
  const qrX = (width - qrSize) / 2;
  const qrY = inset + 6;
  sheet.qr(content.qrText, qrX, qrY, qrSize, { light: PALE });

  // Edge print, the way a lab numbers its frames.
  const edgeText = await fitText(`${content.title}    400    25    25A`, { font: 'sansBold', maxWidth: qrSize, maxSize: 2.7, maxLines: 1 });
  await sheet.within(multiply(translate(qrX - 1.4, qrY + qrSize), rotate(-90)), () =>
    sheet.place(edgeText, { x: 0, y: -2.4, width: qrSize, fill: AMBER }),
  );

  const title = await fitText(content.title, { font: 'display', maxWidth: inner, maxSize: 8.2, maxLines: 2, leading: 1.08, saveLines: true });
  const message = await fitText(content.message, { font: 'sans', maxWidth: inner, maxSize: 4.3, maxLines: 2 });
  const steps = await measureSteps(content.steps, { width: inner, size: 3.2, font: 'sans', numberFont: 'sansBold' });
  const address = await fitText(typedAddress(content), { font: 'sansBold', maxWidth: inner, maxSize: 2.9, maxLines: 3, leading: 1.4 });

  // Share whatever room is left evenly between the blocks, so short and long names both look set on purpose.
  const top = qrY + qrSize;
  const bottom = height - inset - 4.5;
  const heights = [title.height, message.height, steps.height, address.height];
  const gap = Math.min(7, (bottom - top - heights.reduce((sum, value) => sum + value, 0)) / 4);
  let y = top + gap;
  sheet.place(title, { x: edge, y, width: inner, fill: AMBER, rightToLeft });
  y += title.height + gap * 0.8;
  sheet.place(message, { x: edge, y, width: inner, fill: PALE, rightToLeft });
  y += message.height + gap * 1.1;
  placeSteps(sheet, steps, { x: edge, y, width: inner, fill: PALE, numberFill: AMBER });
  sheet.place(address, { x: edge, y: bottom - address.height, width: inner, fill: AMBER, rightToLeft });
}
