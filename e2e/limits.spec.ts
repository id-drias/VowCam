import { expect, test, type Page } from '@playwright/test';
import { mp4 } from '../tests/helpers/clips';
import { createEvent, expectNoPageErrors, newHostPage, newPhone, openCamera, phoneQueue, serverState, shoot, signInAsHost } from './helpers';

let host: Page;

test.beforeAll(async ({ browser }) => {
  host = await newHostPage(browser);
  await signInAsHost(host);
});
test.afterAll(() => host.close());
test.afterEach(expectNoPageErrors);

test('a new guest code shuts out strangers, keeps the show running, and loses nobody’s photos', async ({ browser }) => {
  const event = await createEvent(host, { mode: 'Open Hub Mode' });
  const [slug] = event.guestPath.split('?');
  const sender = await newPhone(browser);
  await openCamera(sender.page, event, 'Tom');
  await shoot(sender.page);
  await expect.poll(async () => (await serverState(sender.page, event)).mediaCount, { timeout: 20_000 }).toBe(1);

  // Somebody who has joined, lost the signal, and taken a photo that nobody else has.
  const offline = await newPhone(browser);
  await openCamera(offline.page, event, 'Lina');
  await offline.context.setOffline(true);
  await shoot(offline.page);
  await expect(offline.page.getByText('1 waiting for signal')).toBeVisible();

  // The hosts' laptop runs the live screen, and a venue's screen that nobody signed in on does too.
  const signedIn = await browser.newContext({ storageState: await host.context().storageState() });
  const laptop = await signedIn.newPage();
  await laptop.goto(`${slug}/live?k=${event.code}`);
  const venue = await browser.newPage();
  await venue.goto(`${slug}/live?k=${event.code}`);
  await expect(venue.getByRole('main').locator('img').first()).toBeVisible();

  await host.goto(`/dashboard/events/${event.id}`);
  await expect(host.getByText('1 of 10')).toBeVisible();
  await host.getByRole('button', { name: 'Make a new code' }).click();
  await host.locator('dialog[open]').getByRole('button', { name: 'Make a new code' }).click();
  await expect(host.getByText(`Code: ${event.code}`)).toBeHidden();
  const code = (await host.getByText(/^Code: /).textContent())!.replace('Code: ', '').trim();
  expect(code).toMatch(/^[A-Z2-9]{6}$/);

  await laptop.waitForResponse((response) => response.url().includes('/live?') && response.ok() && response.request().headers()['x-event-key'] === code);
  await expect(laptop.getByRole('main').locator('img').first()).toBeVisible();
  await expect(venue.getByLabel('Code')).toBeVisible({ timeout: 15_000 });
  await venue.getByLabel('Code').fill(code);
  await venue.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(venue.getByRole('main').locator('img').first()).toBeVisible();

  const stranger = await newPhone(browser);
  await stranger.page.goto(event.guestPath);
  await expect(stranger.page.getByLabel('Code')).toBeVisible();
  await shoot(sender.page);
  await expect.poll(async () => (await serverState(sender.page, event)).mediaCount, { timeout: 20_000 }).toBe(2);

  await offline.context.setOffline(false);
  await expect.poll(() => offline.page.evaluate(async () => navigator.onLine)).toBe(true);
  await expect.poll(() => phoneQueue(offline.page)).toEqual(['waiting']);
  await offline.page.goto(`${slug}?k=${code}`);
  await expect.poll(() => phoneQueue(offline.page), { timeout: 30_000 }).toEqual([]);
  expect((await serverState(offline.page, { ...event, code })).mediaCount).toBe(3);

  await Promise.all([sender.context.close(), offline.context.close(), stranger.context.close(), signedIn.close(), venue.close()]);
});

test('a clip that is too long is refused on the phone, before it costs a shot', async ({ browser }) => {
  const event = await createEvent(host, { mode: 'Open Hub Mode', pass: '€39' });
  const { context, page } = await newPhone(browser);
  await openCamera(page, event);
  const clips = page.locator('input[type=file][multiple]');
  await clips.setInputFiles({ name: 'speech.mp4', mimeType: 'video/mp4', buffer: mp4(300) });
  await expect(page.getByText('speech.mp4 is too long. This event takes clips up to 30 seconds.')).toBeVisible({ timeout: 20_000 });
  expect(await phoneQueue(page)).toEqual([]);
  await clips.setInputFiles({ name: 'kiss.mp4', mimeType: 'video/mp4', buffer: mp4(12) });
  await expect.poll(async () => (await serverState(page, event)).mediaCount, { timeout: 30_000 }).toBe(1);
  expect((await serverState(page, event)).shotsUsed).toBe(1);
  await context.close();
});
