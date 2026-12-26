import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import {
  createEvent,
  expectNoPageErrors,
  newHostPage,
  newPhone,
  openCamera,
  serverState,
  shoot,
  signInAsHost,
  type TestEvent,
} from './helpers';

let host: Page;

test.beforeAll(async ({ browser }) => {
  host = await newHostPage(browser);
  await signInAsHost(host);
});
test.afterAll(() => host.close());
test.afterEach(expectNoPageErrors);

/** A name nobody has used yet, so the tests can run again on the same database. */
const unique = (name: string) => `${name} ${Math.floor(Math.random() * 1e6)}`;

const photos = (page: Page) => page.locator('main button:has(img)');
const openHostGallery = (event: TestEvent) => host.goto(`/dashboard/events/${event.id}/gallery`);

/** The counter moves the moment the shutter is pressed, so ask the server what has really arrived. */
const arrived = (page: Page, event: TestEvent, count: number) =>
  expect.poll(async () => (await serverState(page, event)).mediaCount, { timeout: 20_000 }).toBe(count);

async function openPhotos(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Photos', exact: true }).click();
}

test('photos stay locked behind a countdown, then develop for a guest who is waiting', async ({ browser }) => {
  const event = await createEvent(host, { shots: '10' });
  const { context, page } = await newPhone(browser);
  await openCamera(page, event, 'Nora');
  await shoot(page, 2);
  await arrived(page, event, 2);

  await openPhotos(page);
  await expect(page.getByRole('heading', { name: 'Still developing' })).toBeVisible();
  await expect(page.getByText(/^Unlocks Sunday/).first()).toBeVisible();
  await expect(page.getByText('8 of 10 shots left')).toBeVisible();
  await expect(photos(page)).toHaveCount(0);
  const slug = event.guestPath.match(/^\/e\/([^/?]+)/)![1];
  const early = await page.request.get(`/api/e/${slug}/media`, { headers: { 'X-Event-Key': event.code } });
  expect(early.status()).toBe(423);
  const reminder = await page.request.get((await page.getByRole('link', { name: 'Remind me in my calendar' }).getAttribute('href'))!);
  expect(await reminder.text()).toContain('BEGIN:VEVENT');

  await host.goto(`/dashboard/events/${event.id}`);
  await host.getByRole('button', { name: 'Develop now' }).click();
  await host.locator('dialog[open]').getByRole('button', { name: 'Develop now' }).click();
  await expect(host.getByRole('heading', { name: 'Developed' })).toBeVisible();

  // Coming back to the tab makes the phone look again.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('.develop')).toHaveCount(2);
  await expect(photos(page)).toHaveCount(2);

  await photos(page).first().click();
  const viewer = page.locator('dialog[open]');
  await expect(viewer.getByText(/^Taken by Nora/)).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), viewer.getByRole('button', { name: 'Save' }).click()]);
  expect(download.suggestedFilename()).toMatch(/Nora\.jpg$/);
  await page.goBack();
  await expect(viewer).toHaveCount(0);

  // The show runs once per phone.
  await page.reload();
  await expect(photos(page)).toHaveCount(2);
  await expect(page.locator('.develop')).toHaveCount(0);
  await context.close();
});

test('an approved photo reaches the projector, and a hidden one leaves it', async ({ browser }) => {
  const event = await createEvent(host, { mode: 'Open Hub Mode', approve: true });
  const screen = await newHostPage(browser);
  await screen.goto(event.guestPath.replace('?', '/live?'));
  await expect(screen.getByText('Scan to take photos').first()).toBeVisible();

  const { context, page } = await newPhone(browser);
  await openCamera(page, event, 'Grandma Rosa');
  await shoot(page);
  await arrived(page, event, 1);
  await openPhotos(page);
  await expect(page.getByText('The hosts check photos before they show up here.')).toBeVisible();

  await openHostGallery(event);
  await expect(host.getByRole('button', { name: 'To approve 1' })).toBeVisible();
  await screen.waitForTimeout(6000);
  await expect(screen.locator('figure')).toHaveCount(0);

  await host.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(screen.locator('figcaption', { hasText: 'Grandma Rosa' }).first()).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(photos(page)).toHaveCount(1);

  await host.getByRole('button', { name: /^Open: Grandma Rosa/ }).click();
  await host.keyboard.press('h');
  await expect(host.locator('dialog[open]')).toHaveCount(0);
  await expect(host.getByRole('button', { name: 'Hidden 1' })).toBeVisible();
  await expect(screen.locator('figure')).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(photos(page)).toHaveCount(0);

  await screen.close();
  await context.close();
});

const SPOILED: [name: string, spoil: (screen: Page) => Promise<unknown>][] = [
  ['will not load', (screen) => screen.route(/\/photo\.(mp4|webm)/, (route) => route.abort())],
  ['will not start', (screen) => screen.addInitScript(() => void (HTMLMediaElement.prototype.play = () => Promise.reject(new Error('no'))))],
];
for (const [name, spoil] of SPOILED) {
  test(`a clip that ${name} on the projector does not hold up the show`, async ({ browser }) => {
    test.setTimeout(120_000);
    const event = await createEvent(host, { mode: 'Open Hub Mode', pass: '€39' });
    const { context, page } = await newPhone(browser);
    await openCamera(page, event, 'Uncle Karim');
    const picture = (background: string) => sharp({ create: { width: 800, height: 600, channels: 3, background } }).jpeg().toBuffer();
    await page.locator('input[type=file][multiple]').setInputFiles([
      { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await picture('#0f5bd7') },
      { name: 'b.jpg', mimeType: 'image/jpeg', buffer: await picture('#f0a428') },
    ]);
    await page.getByRole('button', { name: 'Video', exact: true }).click();
    await page.getByRole('button', { name: 'Start recording' }).click();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Stop recording' }).click();
    await arrived(page, event, 3);

    const screen = await newHostPage(browser);
    await spoil(screen);
    await screen.goto(event.guestPath.replace('?', '/live?'));
    // Five changes take in all three pictures. A clip that holds the screen for a minute never gets there.
    const seen: string[] = [];
    const watchShow = async () => {
      const now = await screen
        .locator('div[aria-hidden="false"] figure')
        .first()
        .evaluate((figure) => figure.querySelector('video, img')?.getAttribute('src')?.split('?')[0] ?? '', null, { timeout: 5000 })
        .catch(() => '');
      if (now && now !== seen.at(-1)) seen.push(now);
      return seen.length;
    };
    await expect.poll(watchShow, { timeout: 50_000, intervals: [500] }).toBeGreaterThan(5);
    expect(seen.some((src) => src.includes('thumb.jpg'))).toBe(true);
    await screen.close();
    await context.close();
  });
}

test('an album with the top pass takes uploads, clips and voice notes, and gives them all back in one ZIP', async ({ browser }) => {
  const event = await createEvent(host, { mode: 'Open Hub Mode', pass: '€69', title: unique('Léa & Samir') });
  const folder = event.title.replace(' & ', ' ');
  const { context, page } = await newPhone(browser);
  await openCamera(page, event, 'DJ Mehdi');

  // From the camera roll, with a location that must not survive.
  const picture = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#0f5bd7' } })
    .jpeg()
    .withExif({ IFD3: { GPSLatitude: '36/1 45/1 12/1', GPSLatitudeRef: 'N' } })
    .toBuffer();
  await page.locator('input[type=file][multiple]').setInputFiles({ name: 'beach.jpg', mimeType: 'image/jpeg', buffer: picture });

  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await page.waitForTimeout(1800);
  await page.getByRole('button', { name: 'Stop recording' }).click();

  await page.getByRole('button', { name: 'Voice', exact: true }).click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await page.getByRole('button', { name: 'Send it' }).click();
  await expect(page.getByText('Your voice note is on its way.')).toBeVisible();
  await arrived(page, event, 3);

  // A returning guest gets the same camera again, with every mode.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Video', exact: true })).toBeVisible();
  await openPhotos(page);
  await expect(photos(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Voice notes' }).click();
  await page.getByRole('button', { name: /^Listen.*DJ Mehdi/ }).click();
  await expect(page.getByRole('button', { name: /^Pause.*DJ Mehdi/ })).toBeVisible();
  await page.getByRole('button', { name: 'Videos' }).click();
  await photos(page).first().click();
  await expect.poll(() => page.locator('dialog[open] video').evaluate((video: HTMLVideoElement) => video.videoWidth)).toBeGreaterThan(0);

  await openHostGallery(event);
  await host.getByRole('button', { name: 'Download all originals' }).click();
  await expect(host.getByText(/^3 files/)).toBeVisible();
  const [zip] = await Promise.all([host.waitForEvent('download'), host.getByRole('link', { name: 'Download the ZIP' }).click()]);
  expect(zip.suggestedFilename()).toBe(`${folder}.zip`);
  const bytes = await readFile(await zip.path());
  const names = bytes.toString('utf8');
  for (const kind of ['Photos', 'Videos', 'Voice notes']) expect(names).toContain(`${folder}/${kind}/`);
  expect(bytes.includes(Buffer.from('beach.jpg'))).toBe(false);
  const start = bytes.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  expect((await sharp(bytes.subarray(start, start + picture.length)).metadata()).exif?.includes(Buffer.from([0, 36, 0, 0, 0, 1]))).not.toBe(true);
  await context.close();
});

test('the host clears out many photos at once', async ({ browser }) => {
  const event = await createEvent(host, { mode: 'Open Hub Mode' });
  const { context, page } = await newPhone(browser);
  await openCamera(page, event, 'Tom');
  await shoot(page, 4);
  await arrived(page, event, 4);

  await openHostGallery(event);
  const boxes = host.getByRole('checkbox');
  await expect(boxes).toHaveCount(4);
  await boxes.nth(0).click();
  await boxes.nth(2).click({ modifiers: ['Shift'] });
  await expect(host.getByText('3 selected')).toBeVisible();
  await host.getByRole('button', { name: 'Star', exact: true }).click();
  await expect(host.getByRole('button', { name: 'Favourites 3' })).toBeVisible();

  await boxes.nth(0).click();
  await host.getByRole('button', { name: 'Select all 4' }).click();
  await boxes.nth(3).click();
  await host.getByRole('button', { name: 'Delete', exact: true }).click();
  await host.getByRole('button', { name: 'Delete for good' }).click();
  await expect(boxes).toHaveCount(1);
  await host.reload();
  await expect(boxes).toHaveCount(1);
  await expect(host.getByRole('button', { name: 'All 1' })).toBeVisible();

  // Blocking a guest takes the rest of their photos out of sight.
  await host.getByLabel('Guest').selectOption({ label: 'Tom (1)' });
  await host.getByRole('button', { name: 'Block this guest' }).click();
  await host.locator('dialog[open]').getByRole('button', { name: 'Block', exact: true }).click();
  await expect(host.getByText('Uploads from Tom are off')).toBeVisible();
  await page.reload();
  await expect(page.getByText(/You can’t add photos here|camera is closed/).first()).toBeVisible();
  await context.close();
});

test('signs follow the words and come out as real files', async () => {
  const event = await createEvent(host, { title: unique('Amélie & Karim') });
  const name = event.title.replace(' & ', ' ');
  await host.goto(`/dashboard/events/${event.id}/qr`);
  const preview = host.getByAltText(/^Preview:/);
  await expect(preview).toBeVisible();
  const before = await preview.getAttribute('src');
  await host.getByLabel('Heading').fill('Karim & Amélie');
  await expect.poll(() => preview.getAttribute('src')).not.toBe(before);

  await host.getByLabel('Language').selectOption('fr');
  await expect(host.getByLabel('Short text')).toHaveValue(/^Ce soir, c’est vous/);
  await host.getByText('Welcome sign', { exact: true }).click();
  await expect(host.getByLabel('Welcome line')).toHaveValue('Soyez nos photographes ce soir');
  await host.getByLabel('Language').selectOption('en');
  await expect(host.getByLabel('Heading')).toHaveValue('Karim & Amélie');

  for (const [style, start] of [['Table card', '%PDF-'], ['Place card', '%PDF-'], ['Welcome sign', '%PDF-'], ['Film strip cards', '%PDF-'], ['Acrylic sign', '%PDF-']] as const) {
    await host.getByText(style, { exact: true }).click();
    const [file] = await Promise.all([host.waitForEvent('download'), host.getByRole('link', { name: 'Download PDF' }).click()]);
    expect(file.suggestedFilename()).toBe(`${name} ${style}.pdf`);
    expect((await readFile(await file.path())).subarray(0, 5).toString()).toBe(start);
  }
  const [code] = await Promise.all([host.waitForEvent('download'), host.getByRole('link', { name: 'Download SVG' }).click()]);
  expect(await readFile(await code.path(), 'utf8')).toContain('<svg');
});
