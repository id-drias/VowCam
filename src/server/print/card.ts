import 'server-only';
import { textOn } from '@/lib/color';
import { multiply, rectPath, scale, translate } from './geometry';
import { Sheet } from './sheet';
import { fitText } from './text';

const INK = '#13235b';
const DEEP = '#0b1640';
export const CARD_SIZE = { width: 1200, height: 630 };
/** Cards are measured in pixels: at this density one unit of the sheet is one pixel. */
export const PIXELS = 25.4;

const CAMERA_WIDTH = 640;

interface CameraLook {
  title: string;
  accentColor: string;
}

const circle = (x: number, y: number, radius: number) => rectPath(x - radius, y - radius, radius * 2, radius * 2, radius);

/** The hosts' camera in the same proportions as on the welcome page, where it is 640 units wide. */
export async function drawCamera(sheet: Sheet, { title, accentColor }: CameraLook, x: number, y: number, width: number): Promise<void> {
  await sheet.within(multiply(translate(x, y), scale(width / CAMERA_WIDTH)), async () => {
    sheet.rect(92, 14, 84, 40, '#d93a24', 11);
    sheet.rect(60, 34, 250, 60, INK, 16);
    sheet.rect(474, 36, 116, 50, INK, 10);
    for (let i = 0; i < 9; i++) sheet.rect(483.5 + i * 11.5, 41, 5, 27, '#8db8f5', 2.5);
    sheet.rect(8, 58, 624, 342, INK, 42);
    sheet.rect(8, 100, 624, 257, accentColor);

    const name = await fitText(title, { font: 'display', maxWidth: 200, maxSize: 46, maxLines: 5, leading: 1.06 });
    sheet.place(name, { x: 30, y: 124, width: 200, fill: textOn(accentColor) });

    sheet.rect(292, 66, 104, 62, DEEP, 10);
    sheet.rect(304, 77, 80, 40, '#8db8f5', 5);
    sheet.path('M312 109L336 85L353 85L329 109Z', '#ffffff');
    const rings = [[99, INK], [84.5, '#8d95b5'], [81.5, INK], [64, DEEP], [45, '#0f5bd7'], [23, DEEP]] as const;
    for (const [radius, fill] of rings) sheet.path(circle(344, 236, radius), fill);
    sheet.path(circle(326, 214, 7), '#ffffff');
    sheet.rect(462, 114, 142, 92, INK, 12);
    sheet.rect(471, 123, 124, 74, '#ffffff', 6);
    for (let i = 0; i < 11; i++) sheet.rect(480 + i * 10.4, 123, 4, 74, '#cfdff8');
    sheet.path(circle(586, 232, 11.5), INK);
    sheet.path(circle(586, 232, 6.5), '#f0a428');
  });
}

/** The picture a chat app shows under an event link: the hosts' own camera, with their names on the sleeve. */
export async function drawLinkCard(look: CameraLook): Promise<Buffer> {
  const sheet = new Sheet(CARD_SIZE.width, CARD_SIZE.height);
  sheet.rect(0, 0, CARD_SIZE.width, CARD_SIZE.height, '#cfdff8');
  await drawCamera(sheet, look, 146, 26, 908);
  return sheet.toPng(PIXELS);
}
