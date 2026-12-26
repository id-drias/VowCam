import { expect, test, type Page } from '@playwright/test';
import {
  createEvent,
  expectNoPageErrors,
  newHostPage,
  newPhone,
  openCamera,
  phoneQueue,
  serverState,
  shoot,
  shutter,
  signInAsHost,
  waitForViewfinder,
  type TestEvent,
} from './helpers';

let host: Page;
let event: TestEvent;

test.beforeAll(async ({ browser }) => {
  host = await newHostPage(browser);
  await signInAsHost(host);
  event = await createEvent(host);
});
test.afterAll(() => host.close());
test.afterEach(expectNoPageErrors);

test('a guest types the code, shoots, and keeps their count after a reload', async ({ browser }) => {
  const { context, page } = await newPhone(browser);
  await page.goto(event.guestPath.split('?')[0]!);
  await page.getByLabel('Code').fill('WRONG2');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByText('That is not the code')).toBeVisible();

  await page.getByLabel('Code').fill(event.code.toLowerCase());
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await page.getByLabel(/Your name/).fill('Nora');
  await page.getByRole('button', { name: 'Open the camera' }).click();
  await waitForViewfinder(page);

  await shoot(page, 2);
  await expect(shutter(page)).toHaveAccessibleName('Take a picture. 23 of 25 shots left');
  await expect.poll(async () => (await serverState(page, event)).shotsUsed).toBe(2);
  await expect.poll(() => phoneQueue(page)).toEqual([]);

  await page.reload();
  await expect(shutter(page)).toHaveAccessibleName('Take a picture. 23 of 25 shots left');
  await context.close();
});

test('guests keep the film look, and do not download the hosts’ lettering', async ({ browser }) => {
  const fontOf = (page: Page) => page.getByRole('main').evaluate((main) => getComputedStyle(main).fontFamily.split(',')[0]);
  const { context, page } = await newPhone(browser);
  const fonts: string[] = [];
  page.on('request', (request) => request.url().includes('/fonts/') && fonts.push(request.url()));
  await page.goto(event.guestPath);
  await expect(page.getByRole('button', { name: 'Open the camera' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await fontOf(page)).toBe('"Special Gothic"');
  expect(fonts.join(' ')).toContain('special-gothic');
  expect(fonts.join(' ')).not.toContain('instrument');
  await context.close();

  await host.goto('/dashboard');
  expect(await fontOf(host)).toBe('"Instrument Sans"');
  await expect(host.getByRole('link', { name: 'VowCam', exact: true })).toBeVisible();
});

test('closing the page right after the shutter does not lose the shot', async ({ browser }) => {
  const { context, page } = await newPhone(browser);
  await openCamera(page, event, 'Hasty Hugo');
  // Hold development up, as a slow phone would, and leave in the middle of it.
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: Parameters<typeof post>) {
      const { onmessage } = this;
      this.onmessage = (message) => ('print' in message.data ? undefined : onmessage?.call(this, message));
      return post.apply(this, args);
    } as typeof post;
  });
  await shoot(page);
  await expect.poll(() => phoneQueue(page)).toEqual(['raw']);
  await page.reload();
  await expect(shutter(page)).toHaveAccessibleName('Take a picture. 24 of 25 shots left');
  await expect.poll(async () => (await serverState(page, event)).shotsUsed, { timeout: 20_000 }).toBe(1);
  await expect.poll(() => phoneQueue(page)).toEqual([]);
  await context.close();
});

test('photos taken without signal survive a reload and send themselves later', async ({ browser }) => {
  const { context, page } = await newPhone(browser);
  const alreadyThere = (await serverState(page, event)).mediaCount;
  await openCamera(page, event, 'Offline Olga');
  await shoot(page);
  await expect.poll(() => phoneQueue(page)).toEqual([]);
  // The page saves itself for offline use a few seconds after joining.
  await expect
    .poll(() => page.evaluate(async () => (await (await caches.open('pages-v1')).keys()).length), { timeout: 15_000 })
    .toBeGreaterThan(0);
  await page.waitForTimeout(5000);

  await context.setOffline(true);
  await waitForViewfinder(page);
  await shoot(page, 3);
  await expect(page.getByText('3 waiting for signal')).toBeVisible();

  await page.reload();
  await expect(shutter(page)).toHaveAccessibleName('Take a picture. 21 of 25 shots left');
  await expect(page.getByText('3 waiting for signal')).toBeVisible();
  await waitForViewfinder(page);
  await shoot(page);
  await expect(page.getByText('4 waiting for signal')).toBeVisible();

  await context.setOffline(false);
  await expect.poll(() => phoneQueue(page), { timeout: 30_000 }).toEqual([]);
  expect(await serverState(page, event)).toEqual({ shotsUsed: 5, mediaCount: alreadyThere + 5 });
  await page.reload();
  await expect(shutter(page)).toHaveAccessibleName('Take a picture. 20 of 25 shots left');
  await context.close();
});

test('the page speaks the language of the phone', async ({ browser }) => {
  const { context, page } = await newPhone(browser, 'ar-DZ');
  await page.goto(event.guestPath);
  await expect(page.getByRole('button', { name: 'افتح الكاميرا' })).toBeVisible();
  await expect(page.locator('[dir="rtl"]').first()).toBeVisible();
  await page.getByRole('combobox').selectOption('fr');
  await expect(page.getByRole('button', { name: 'Ouvrir l’appareil photo' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Ouvrir l’appareil photo' })).toBeVisible();
  await context.close();
});
