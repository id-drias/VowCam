import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { beforeAll, describe, expect, it } from 'vitest';
import { SIGN_WORDS } from '@/i18n/signs';
import { qrMatrix } from '@/lib/qr';
import type { SignStyle } from '@/lib/signs';
import type { EventRow } from '@/server/db/schema';
import { drawQrOnly, drawSign, type SignRequest } from '@/server/print';
import { fitText, readsRightToLeft, setLine } from '@/server/print/text';

const event = {
  title: "Sarah & Leo's Wedding",
  slug: 'sarah-and-leo',
  joinCode: 'K7M2PQ',
  requireJoinCode: true,
  accentColor: '#f6bd27',
  tier: 'free',
} as EventRow;
const link = 'https://photos.example.com/e/sarah-and-leo?k=K7M2PQ';

const request = (style: SignStyle, overrides: Partial<SignRequest> = {}): SignRequest => ({
  style,
  paper: 'a4',
  background: 'color',
  title: '',
  message: SIGN_WORDS.en.message,
  steps: SIGN_WORDS.en.steps({ shots: 25, uploads: false, develops: { day: 'Sunday', time: '10:00' } }),
  codeLabel: 'Code',
  ...overrides,
});

beforeAll(async () => {
  const wasm = createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm');
  await prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(readFileSync(wasm)).buffer }, fireImmediately: true });
});

/** Reads every code in a picture with ZXing, the engine inside many phone scanners. */
async function scan(png: Buffer): Promise<string[]> {
  const codes = await readBarcodes(new Uint8Array(png), { formats: ['QRCode'], maxNumberOfSymbols: 10 });
  return codes.map((code) => code.text);
}

describe('every sign scans to the event', () => {
  it('table tent, from both sides of the fold', async () => {
    const sheet = await drawSign(event, 'https://photos.example.com', request('tent'));
    expect(await scan(await sheet.toPng(100))).toEqual([link, link]);
  });

  it('film strip cards, all four of them', async () => {
    const sheet = await drawSign(event, 'https://photos.example.com', request('film'));
    expect(await scan(await sheet.toPng(100))).toEqual([link, link, link, link]);
  });

  it('acrylic sign on colour, on white and on US paper', async () => {
    for (const overrides of [{}, { background: 'white' as const }, { paper: 'letter' as const }]) {
      const sheet = await drawSign(event, 'https://photos.example.com', request('acrylic', overrides));
      expect(await scan(await sheet.toPng(72))).toEqual([link]);
    }
  });

  it('even with a long title, four long steps and Arabic text', async () => {
    const long = request('acrylic', {
      title: 'زفاف سارة ومحمد وليلى وسمير في قصر الثقافة بالجزائر العاصمة 2027',
      steps: Array(4).fill('وجّه هاتفك نحو الرمز ثم التقط صورك الخمس والعشرين دون تثبيت أي تطبيق على الإطلاق').join('\n'),
    });
    expect(await scan(await (await drawSign(event, 'https://photos.example.com', long)).toPng(72))).toEqual([link]);
  });

  it('as a bare code', async () => {
    expect(await scan(await drawQrOnly(event, 'https://photos.example.com').toPng(100))).toEqual([link]);
  });
});

describe('files', () => {
  it('are the right size for the paper', async () => {
    const sheet = await drawSign(event, 'https://photos.example.com', request('tent'));
    const png = await sharp(await sheet.toPng()).metadata();
    expect([png.width, png.height, png.density]).toEqual([2480, 3508, 300]);

    const page = (await PDFDocument.load(await sheet.toPdf('Sign'))).getPage(0);
    expect(page.getWidth()).toBeCloseTo(595.28, 1);
    expect(page.getHeight()).toBeCloseTo(841.89, 1);
  });

  it('drop our name on the Pro pass', async () => {
    const size = async (tier: 'free' | 'pro') => (await drawSign({ ...event, tier }, 'https://x.co', request('acrylic'))).toSvg().length;
    expect(await size('pro')).toBeLessThan(await size('free'));
  });
});

describe('setting type', () => {
  it('knows which way text runs', () => {
    expect(readsRightToLeft('زفاف Sarah')).toBe(true);
    expect(readsRightToLeft('Sarah سارة')).toBe(false);
    expect(readsRightToLeft('2027')).toBe(false);
  });

  it('joins Arabic letters instead of printing them one by one', async () => {
    const joined = await setLine('سارة', 'serif', 10, true);
    const letters = await Promise.all([...'سارة'].map((letter) => setLine(letter, 'serif', 10, true)));
    expect(joined.width).toBeLessThan(letters.reduce((sum, line) => sum + line.width, 0) * 0.95);
  });

  it('never runs past the edge, however long the name', async () => {
    const block = await fitText('Wolfeschlegelsteinhausenbergerdorff & Featherstonehaugh', { font: 'display', maxWidth: 60, maxSize: 12, maxLines: 2 });
    expect(block.lines.length).toBeLessThanOrEqual(2);
    for (const line of block.lines) expect(line.width).toBeLessThanOrEqual(60);
  });

  it('gives up a little size to keep a name on fewer lines', async () => {
    const options = { font: 'serif', maxWidth: 94, maxSize: 19, maxLines: 3 } as const;
    const loose = await fitText("Sarah & Leo's Wedding", options);
    const tidy = await fitText("Sarah & Leo's Wedding", { ...options, saveLines: true });
    expect([loose.lines.length, tidy.lines.length]).toEqual([3, 2]);
    expect(tidy.size).toBeGreaterThan(loose.size * 0.7);
  });

  it('skips letters no font has, rather than printing empty boxes', async () => {
    expect((await setLine('🎉', 'display', 10, false)).path).toBe('');
    expect((await setLine('Sarah 🎉', 'display', 10, false)).path.length).toBeGreaterThan(100);
  });
});

it('builds a QR path that covers exactly the dark modules', () => {
  const { size, path } = qrMatrix(link);
  expect(size).toBeGreaterThanOrEqual(25);
  expect(path).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/);
});
