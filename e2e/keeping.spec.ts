import { expect, test } from '@playwright/test';
import { createEvent, expectNoPageErrors, newHostPage, newPhone, openCamera, serverState, shoot, signInAsHost } from './helpers';

test.afterEach(expectNoPageErrors);

test('a guest reports a photo, and the hosts find it, keep it or hide it', async ({ browser }) => {
  const host = await newHostPage(browser);
  await signInAsHost(host);
  const event = await createEvent(host, { reveal: 'instant' });
  const { context, page } = await newPhone(browser);
  await openCamera(page, event);
  await shoot(page, 2);
  await expect.poll(async () => (await serverState(page, event)).mediaCount, { timeout: 20_000 }).toBe(2);

  const pictures = page.getByRole('main').locator('button:has(img)');
  const dialog = page.getByRole('dialog', { name: 'Report this photo' });
  const thanks = page.getByText('Thank you. The hosts have been told.');
  const close = () => page.getByRole('status').getByRole('button', { name: 'Close' }).click();
  await page.goto(`${event.guestPath}#photos`);
  await expect(pictures).toHaveCount(2);
  await pictures.first().click();
  await page.getByRole('button', { name: 'Report' }).click();
  // Escape closes the question, and not the picture under it.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Report' }).click();
  await dialog.getByLabel('I’m in it, and I don’t want to be').check();
  await dialog.getByLabel('Message to the hosts').fill('Please take it out');
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(thanks).toBeVisible();
  await close();

  await host.goto(`/dashboard/events/${event.id}`);
  await expect(host.getByText('Somebody reported a file.')).toBeVisible();
  await host.getByRole('link', { name: 'Look at it' }).click();
  await expect(host.getByText('Somebody in it does not want to be: “Please take it out”')).toBeVisible();
  await host.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(host.getByText('Nothing is reported.')).toBeVisible();

  // Said to be illegal: gone at once, also on the phone that reported it, until the hosts have looked.
  await page.goto(`${event.guestPath}#photos`);
  await pictures.nth(1).click();
  await page.getByRole('button', { name: 'Report' }).click();
  await dialog.getByLabel('It is illegal or intimate').check();
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(thanks).toBeVisible();
  await close();
  await expect(pictures).toHaveCount(1);
  await expect(page).toHaveURL(/#photos$/);

  // In the viewer, "Hide" confirms it. It must not bring it back.
  await host.goto(`/dashboard/events/${event.id}/gallery?filter=reported`);
  await host.getByRole('button', { name: /^Open:/ }).click();
  await host.keyboard.press('h');
  await expect(host.getByText('Nothing is reported.')).toBeVisible();
  await page.reload();
  await expect(pictures).toHaveCount(1);
  await context.close();
  await host.close();
});

test('a pass that includes clips says when they are off, and turns them on', async ({ browser }) => {
  const host = await newHostPage(browser);
  await signInAsHost(host);
  const event = await createEvent(host, { pass: '€69' });
  await host.goto(`/dashboard/events/${event.id}/pass`);
  await expect(host.getByText('Your event is in Disposable Mode, which takes photos only.')).toBeVisible();
  // What the pass sells is on without looking for it.
  await host.goto(`/dashboard/events/${event.id}/settings`);
  await expect(host.getByRole('checkbox', { name: /Keep an unfiltered copy/ })).toBeChecked();

  await host.goto(`/dashboard/events/${event.id}`);
  await expect(host.getByRole('heading', { name: 'Clips and voice notes are off' })).toBeVisible();
  await expect(host.getByText(/^Online until 1\d June \d{4}/)).toBeVisible();
  await host.getByRole('button', { name: 'Turn on clips and voice notes' }).click();
  await host.getByRole('button', { name: 'Turn on', exact: true }).click();
  await expect(host.getByRole('heading', { name: 'Clips and voice notes are off' })).toBeHidden();
  await expect(host.getByText('Still developing')).toBeVisible();
  await host.close();
});

test('a wedding abroad develops by the clock there', async ({ browser }) => {
  const host = await newHostPage(browser);
  await signInAsHost(host);
  await host.goto('/dashboard/new');
  await host.getByLabel('Names or event title').fill(`Far away ${Date.now()}`);
  await host.getByLabel('Date', { exact: true }).fill(`${new Date().getFullYear() + 1}-06-12`);
  await host.getByLabel('Time zone').selectOption('Pacific/Tahiti');
  await expect(host.getByText('Pacific/Tahiti time')).toBeVisible();
  await host.getByRole('button', { name: 'Create event' }).click();
  await expect(host.getByText('Your camera is loaded')).toBeVisible();
  await expect(host.getByText(/Guests see a countdown until .*June 13 at 10:00/)).toBeVisible();
  await host.getByRole('link', { name: 'Settings' }).click();
  await expect(host.getByLabel('Time zone')).toHaveValue('Pacific/Tahiti');
  await host.close();
});

test('a host deletes their account, and everything in it is gone', async ({ browser }) => {
  const host = await newHostPage(browser);
  const email = await signInAsHost(host);
  const event = await createEvent(host);
  await host.getByRole('contentinfo').getByRole('link', { name: 'Your account' }).click();
  await expect(host.getByText('This deletes your account and your event')).toBeVisible();
  const button = host.getByRole('button', { name: 'Delete my account' });
  await expect(button).toBeDisabled();
  await host.getByLabel(`Type ${email} to confirm`).fill(email);
  await button.click();
  await expect(host.getByText('Your account is deleted.')).toBeVisible();
  await host.goto('/dashboard');
  await expect(host.getByLabel('Email')).toBeVisible();

  const { context, page } = await newPhone(browser);
  await page.goto(event.guestPath);
  await expect(page.getByRole('heading', { name: 'There is no event here' })).toBeVisible();
  await context.close();
  await host.close();
});

test('the privacy page speaks French, and says how long photos stay', async ({ browser }) => {
  const { context, page } = await newPhone(browser, 'fr-FR');
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Confidentialité');
  await expect(page.getByText('au plus tard 30 jours après l’événement avec Intime')).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByText('at most 30 days after the event with Intimate')).toBeVisible();
  await context.close();
});
