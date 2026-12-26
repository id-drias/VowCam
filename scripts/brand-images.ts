/**
 * Draws the app icons and the picture that chat apps and social networks show
 * for the website. Run `npm run brand:images` after changing src/lib/brand.ts
 * or src/app/icon.svg.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { BRAND } from '@/lib/brand';
import { LOGO_SIZE } from '@/lib/logo';
import { CARD_SIZE, drawCamera, PIXELS } from '@/server/print/card';
import { Sheet } from '@/server/print/sheet';
import { fitText } from '@/server/print/text';

const SLATE = '#223632';
const CREAM = '#faf9f5';

const logo = await readFile('src/app/icon.svg');
const mark = (size: number) => sharp(logo, { density: (72 * size) / 64 }).resize(size, size).png().toBuffer();

/** The logo on cream, with room around it for phones that cut icons into circles. */
async function onCream(size: number, share: number): Promise<Buffer> {
  const background = sharp({ create: { width: size, height: size, channels: 3, background: CREAM } });
  return background.composite([{ input: await mark(Math.round(size * share)) }]).png().toBuffer();
}

async function siteCard(): Promise<Buffer> {
  const { width, height } = CARD_SIZE;
  const sheet = new Sheet(width, height);
  sheet.rect(0, 0, width, height, SLATE);
  const headline = await fitText('Everyone gets 25 shots. Nobody sees them till morning.', {
    font: 'instrumentBold',
    maxWidth: 1060,
    maxSize: 72,
    maxLines: 2,
    leading: 1.1,
  });
  sheet.place(headline, { x: 64, y: 62, width: 1060, fill: CREAM });
  const logo = 380;
  sheet.logo(40, height - 50 - (logo * LOGO_SIZE.height) / LOGO_SIZE.width, logo, { ink: CREAM });
  await drawCamera(sheet, { title: 'Nora & Sami', accentColor: '#f0a428' }, 500, 246, 660);
  return sheet.toPng(PIXELS);
}

await mkdir('public/icons', { recursive: true });
await Promise.all([
  mark(192).then((image) => writeFile('public/icons/icon-192.png', image)),
  mark(512).then((image) => writeFile('public/icons/icon-512.png', image)),
  onCream(512, 0.68).then((image) => writeFile('public/icons/maskable-512.png', image)),
  onCream(180, 0.9).then((image) => writeFile('src/app/apple-icon.png', image)),
  siteCard().then((image) => writeFile('src/app/opengraph-image.png', image)),
]);
await writeFile('src/app/opengraph-image.alt.txt', `${BRAND.name}: ${BRAND.description}`);
console.log('Icons and the site card are up to date.');
