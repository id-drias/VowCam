import { devices, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

const pageErrors: string[] = [];

/** Collects uncaught errors and hydration mismatches, which people never see but always mean a bug. */
function watch(page: Page): Page {
  page.on('pageerror', (error) => pageErrors.push(error.message));
  return page;
}

/** Call from `test.afterEach`. */
export function expectNoPageErrors(): void {
  expect(pageErrors.splice(0)).toEqual([]);
}

let hosts = 0;

/** Hosts sign in from their own homes. From one address, the sixth sign-in within a minute is refused. */
export const newHostPage = async (browser: Browser, locale = 'en-US'): Promise<Page> =>
  watch(await browser.newPage({ locale, extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${++hosts}` } }));

/** Signs in through the real email flow; without an email provider the page shows the link itself. */
export async function signInAsHost(page: Page, returnTo = '/dashboard'): Promise<string> {
  const email = `host-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto(`/sign-in?next=${encodeURIComponent(returnTo)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await page.getByRole('link', { name: 'Open my sign-in link' }).click();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(`**${returnTo}`);
  return email;
}

/** From the order page to the pass. */
export async function orderAndPay(page: Page, price: string): Promise<void> {
  await page.getByText('I have read and accept the terms').click();
  await page.getByText('Please start my pass right away').click();
  await page.getByRole('button', { name: `Order and pay ${price}` }).click();
  await page.getByRole('button', { name: 'Pretend to pay' }).click();
  await expect(page.getByText('Payment received')).toBeVisible();
}

export interface EventOptions {
  title?: string;
  mode?: 'Disposable Mode' | 'Open Hub Mode';
  shots?: string;
  reveal?: 'instant' | 'delayed';
  approve?: boolean;
  pass?: '€39' | '€69';
}

export interface TestEvent {
  id: string;
  title: string;
  /** Path with the code in it, as the QR has it. */
  guestPath: string;
  code: string;
}

export async function createEvent(page: Page, options: EventOptions = {}): Promise<TestEvent> {
  const title = options.title ?? `Nora and Sam ${Math.floor(Math.random() * 1e6)}`;
  const nextYear = new Date().getFullYear() + 1;
  await page.goto('/dashboard/new');
  await page.getByLabel('Names or event title').fill(title);
  await page.getByLabel('Date', { exact: true }).fill(`${nextYear}-06-12`);
  if (options.mode) await page.getByText(options.mode, { exact: true }).click();
  if (options.shots) await page.getByText(options.shots, { exact: true }).click();
  if (options.reveal) {
    await page.getByText(options.reveal === 'instant' ? 'Straight away' : 'All at once, at a set time').click();
  }
  if (options.approve) await page.getByText('I approve photos before guests see them').click();
  await page.getByRole('button', { name: 'Create event' }).click();
  await expect(page.getByText('Your camera is loaded')).toBeVisible();

  const id = new URL(page.url()).pathname.split('/').at(-1)!;
  const guestPath = (await page.getByRole('link', { name: 'Open the live screen' }).getAttribute('href'))!.replace('/live', '');

  if (options.pass) {
    await page.goto(`/dashboard/events/${id}/pass`);
    await page.getByRole('link', { name: `Upgrade for ${options.pass}` }).click();
    await orderAndPay(page, options.pass);
  }
  return { id, title, guestPath, code: guestPath.split('k=')[1]! };
}

/** A separate phone with its own storage, like a different guest. */
export async function newPhone(browser: Browser, locale = 'en-US'): Promise<{ context: BrowserContext; page: Page }> {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
  const context = await browser.newContext({
    viewport,
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    locale,
    permissions: ['camera', 'microphone'],
  });
  return { context, page: watch(await context.newPage()) };
}

export const shutter = (page: Page) => page.getByRole('button', { name: /^Take a picture/ });

export async function openCamera(page: Page, event: TestEvent, name = ''): Promise<void> {
  await page.goto(event.guestPath);
  if (name) await page.getByLabel(/Your name/).fill(name);
  await page.getByRole('button', { name: 'Open the camera' }).click();
  await waitForViewfinder(page);
}

export async function waitForViewfinder(page: Page): Promise<void> {
  await expect(shutter(page)).toHaveAttribute('aria-disabled', 'false', { timeout: 15_000 });
}

export async function shoot(page: Page, times = 1): Promise<void> {
  for (let i = 0; i < times; i++) {
    const before = await shutter(page).getAttribute('aria-label');
    await shutter(page).click();
    await expect(shutter(page)).not.toHaveAttribute('aria-label', before!);
    if (i < times - 1) await waitForViewfinder(page);
  }
}

/** What the server knows about this phone and event. */
export async function serverState(page: Page, event: TestEvent): Promise<{ shotsUsed: number; mediaCount: number }> {
  const slug = event.guestPath.match(/^\/e\/([^/?]+)/)![1];
  const response = await page.request.get(`/api/e/${slug}/state`, { headers: { 'X-Event-Key': event.code } });
  const body = (await response.json()) as { guest: { shotsUsed: number } | null; event: { mediaCount: number } };
  return { shotsUsed: body.guest?.shotsUsed ?? 0, mediaCount: body.event.mediaCount };
}

/** Shots stored on the phone, by state. */
export function phoneQueue(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const open = indexedDB.open('disposable-camera');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const items = open.result.transaction('items').objectStore('items').getAll();
          items.onsuccess = () => {
            open.result.close();
            resolve((items.result as { state: string }[]).map((item) => item.state));
          };
        };
      }),
  );
}
