import 'server-only';
import { fitText } from '../text';
import { measureSteps, placeSteps, typedAddress, type SignTemplate } from './shared';

const INK = '#13235b';

/** One bold page for an acrylic stand or an easel. On white it can also go on clear film. */
export const acrylicTemplate = (background: 'color' | 'white'): SignTemplate => ({
  async draw(sheet, content) {
    const { width, height } = sheet;
    const margin = width * 0.095;
    const inner = width - margin * 2;
    const fill = background === 'color' ? content.onAccent : INK;
    const { rightToLeft } = content;
    if (background === 'color') sheet.rect(0, 0, width, height, content.accent);

    const message = await fitText(content.message, { font: 'regular', maxWidth: inner, maxSize: 8, maxLines: 2 });
    sheet.place(message, { x: margin, y: margin, width: inner, fill, rightToLeft });
    const title = await fitText(content.title, { font: 'light', maxWidth: inner, maxSize: 31, maxLines: 3, leading: 0.98, saveLines: true });
    const titleY = margin + message.height + 7;
    sheet.place(title, { x: margin, y: titleY, width: inner, fill, rightToLeft });

    const steps = await measureSteps(content.steps, { width: inner, size: 6.4, font: 'regular', numberFont: 'light' });
    const address = await fitText(typedAddress(content), { font: 'regular', maxWidth: inner, maxSize: 4.6, maxLines: 3, leading: 1.4 });
    const credit = content.credit ? await fitText(content.credit, { font: 'regular', maxWidth: inner, maxSize: 3.2, maxLines: 1 }) : null;
    const footer = address.height + (credit ? credit.height + 4 : 0);
    const stepsY = height - margin - footer - 11 - steps.height;

    const room = { top: titleY + title.height + 11, bottom: stepsY - 11 };
    const qrSize = Math.min(inner, room.bottom - room.top);
    // On white the quiet zone is invisible, so line the pattern itself up with the text.
    const hang = background === 'white' ? sheet.quietZone(content.qrText, qrSize) : 0;
    const qrX = rightToLeft ? width - margin - qrSize + hang : margin - hang;
    sheet.qr(content.qrText, qrX, room.top + (room.bottom - room.top - qrSize) / 2, qrSize, { radius: 3 });

    placeSteps(sheet, steps, { x: margin, y: stepsY, width: inner, fill, numberFill: fill });
    sheet.place(address, { x: margin, y: height - margin - footer, width: inner, fill, rightToLeft });
    if (credit) sheet.place(credit, { x: margin, y: height - margin - credit.height, width: inner, fill, rightToLeft });
  },
});
