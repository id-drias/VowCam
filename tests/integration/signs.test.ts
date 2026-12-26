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
import { suggestWords } from '@/server/print/words';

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
  date: '12 June 2027',
  invite: SIGN_WORDS.en.invite,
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
  const versions = [{}, { background: 'white' as const }, { paper: 'letter' as const }];
  it.each(versions.flatMap((version) => [['table', 2, version], ['place', 6, version]] as const))('%s cards, all %i of them, with %o', async (style, cards, version) => {
    const sheet = await drawSign(event, 'https://photos.example.com', request(style, version));
    expect(await scan(await sheet.toPng(150))).toEqual(Array(cards).fill(link));
  });

  it('welcome sign, in either ink and on either paper', async () => {
    for (const overrides of [{}, { background: 'white' as const }, { paper: 'letter' as const }]) {
      const sheet = await drawSign(event, 'https://photos.example.com', request('welcome', overrides));
      expect(await scan(await sheet.toPng(72))).toEqual([link]);
    }
  });

  it.each([['table', 2], ['place', 6], ['welcome', 1]] as const)('%s design too, with long names, long words and Arabic text', async (style, cards) => {
    const long = {
      title: 'Wolfeschlegelsteinhausenbergerdorff & Featherstonehaugh',
      date: 'Saturday the twelfth of June, 2027, 4 pm',
      invite: 'word '.repeat(24),
      message: 'Be our photographer '.repeat(8),
      steps: Array(4).fill('Take as many photos as you like tonight, no app needed').join('\n'),
    };
    const arabic = { title: 'سارة & محمد', invite: SIGN_WORDS.ar.invite, message: SIGN_WORDS.ar.message, steps: SIGN_WORDS.ar.steps({ shots: 25, uploads: false, develops: null }) };
    for (const words of [long, arabic]) {
      const sheet = await drawSign(event, 'https://photos.example.com', request(style, words));
      expect(await scan(await sheet.toPng(150))).toEqual(Array(cards).fill(link));
    }
  });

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

  it.each(['table', 'place', 'welcome', 'acrylic'] as const)('drop our name from the %s design with the top pass', async (style) => {
    const size = async (tier: 'free' | 'pro') => (await drawSign({ ...event, tier }, 'https://x.co', request(style))).toSvg().length;
    expect(await size('pro')).toBeLessThan(await size('free'));
  });

  it('print the website’s cards at the sizes it promises', async () => {
    for (const [style, size, cards] of [['table', 120, 2], ['place', 80, 6]] as const) {
      const svg = (await drawSign(event, 'https://x.co', request(style))).toSvg();
      const papers = [...svg.matchAll(/<path d="M([\d.]+) ([\d.]+)L([\d.]+) [\d.]+L[\d.]+ ([\d.]+)L[^"]*" fill="#faf9f5"/g)]
        .map(([, left, top, right, bottom]) => [Number(right) - Number(left), Number(bottom) - Number(top)])
        .filter(([width]) => width! > size - 1);
      expect(papers).toHaveLength(cards);
      for (const [width, height] of papers) expect([width, height]).toEqual([expect.closeTo(size, 2), expect.closeTo(size, 2)]);
    }
  });

  it('keep names and words readable, however many of them a host types', async () => {
    /** Height in millimetres of the tallest slate shape in part of the first card: a capital letter, or a line of them. */
    const tallest = async (words: Partial<SignRequest>, [top, bottom]: [number, number]) => {
      const svg = (await drawSign({ ...event, tier: 'pro' }, 'https://x.co', request('table', { date: '', ...words }))).toSvg();
      const [left, first] = [(210 - 120) / 2, (297 - 247) / 2];
      const heights = [...svg.matchAll(/<path d="([^"]*)" fill="#223632"/g)].map(([, path]) => {
        const points = [...path!.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x) - left, Number(y) - first] as const);
        const ys = points.map(([, y]) => y);
        const inside = points.every(([x, y]) => x > 5 && x < 118 && y > top && y < bottom);
        return inside && points.length > 60 ? Math.max(...ys) - Math.min(...ys) : 0;
      });
      return Math.max(...heights);
    };
    expect(await tallest({ title: 'Sarah & Leo’s Wedding Weekend at Château de Chantilly', invite: '' }, [8, 60])).toBeGreaterThan(6);
    expect(await tallest({ title: 'A', invite: 'Tonight,\nyou’re\nthe\nphotographer.\nScan,\nthen shoot.' }, [80, 118])).toBeGreaterThan(2.2);
  });

  it('use one ink when asked', async () => {
    const colours = async (style: SignStyle, background: 'color' | 'white') =>
      new Set([...(await drawSign(event, 'https://x.co', request(style, { background }))).toSvg().matchAll(/fill="(#[0-9a-f]+)"/g)].map(([, fill]) => fill));
    for (const style of ['table', 'place', 'welcome'] as const) {
      expect([...(await colours(style, 'white'))].sort()).toEqual(['#223632', '#fff', '#ffffff']);
      expect(await colours(style, 'color')).toContain('#d4af37');
    }
  });
});

describe('ready-made words', () => {
  it('put the date in the language of the sign', () => {
    const words = suggestWords({ ...event, eventDate: '2027-05-01', timezone: 'Pacific/Auckland', mode: 'hybrid', shotLimitPerGuest: null, revealAt: null } as EventRow, 'en-GB');
    expect([words.en.date, words.fr.date, words.es.date]).toEqual(['1 May 2027', '1er mai 2027', '1 de mayo de 2027']);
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

  it('finds a face for names the website’s lettering does not have', async () => {
    for (const font of ['forum', 'instrument', 'instrumentBold'] as const) {
      for (const name of ['Łukasz', 'Çağla', 'سارة', 'Ольга']) {
        const letters = await Promise.all([...name].map((letter) => setLine(letter, font, 10, false)));
        expect(letters.every((letter) => letter.path.length > 0)).toBe(true);
      }
    }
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
