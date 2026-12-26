import { expect, test, type Page } from '@playwright/test';
import { expectNoPageErrors, newHostPage, orderAndPay } from './helpers';

const day = `${new Date().getFullYear() + 1}-06-12`;
/** The address the website's "Create Your Event" opens. */
const fromWebsite = (title: string, pass?: string) =>
  `/dashboard/new?${new URLSearchParams({ title, date: day, mode: 'hybrid', ...(pass && { pass }) })}`;

test.afterEach(expectNoPageErrors);

async function askForLink(page: Page): Promise<string> {
  await page.getByLabel('Email').fill(`host-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  return (await page.getByRole('link', { name: 'Open my sign-in link' }).getAttribute('href'))!;
}

async function openLink(page: Page, link: string): Promise<void> {
  await page.goto(link);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function expectFilledIn(page: Page, title: string): Promise<void> {
  await expect(page.getByLabel('Names or event title')).toHaveValue(title);
  await expect(page.getByLabel('Date', { exact: true })).toHaveValue(day);
  await expect(page.getByRole('radio', { name: /Open Hub Mode/ })).toBeChecked();
}

test('details from the website survive signing in, and the chosen pass comes next', async ({ browser }) => {
  const title = `Zoé & Sami ${Date.now()}`;
  const page = await newHostPage(browser);
  await page.goto(fromWebsite(title, 'pro'));
  await openLink(page, await askForLink(page));
  await expectFilledIn(page, title);

  await page.getByRole('button', { name: 'Create event' }).click();
  await expect(page.getByText('You chose the Weekend Estate pass')).toBeVisible();
  await page.getByRole('link', { name: 'Upgrade for €69' }).click();
  await orderAndPay(page, '€69');
  await expect(page.getByText('You chose the Weekend Estate pass')).toBeHidden();
  await page.close();
});

test('somebody who read the website in French pays in French, whatever their browser speaks', async ({ browser }) => {
  const page = await newHostPage(browser);
  await page.goto(`${fromWebsite(`Léa & Tom ${Date.now()}`, 'pro')}&lang=fr`);
  await openLink(page, await askForLink(page));
  await page.getByRole('button', { name: 'Create event' }).click();
  await expect(page.getByText('Vous avez choisi la formule Week-end au domaine')).toBeVisible();
  await page.close();
});

test('a sign-in link that was already used does not lose the details', async ({ browser }) => {
  const title = `Inès & Tom ${Date.now()}`;
  const first = await newHostPage(browser);
  await first.goto(fromWebsite(title));
  const link = await askForLink(first);
  await openLink(first, link);
  await expectFilledIn(first, title);
  await first.getByRole('button', { name: 'Create event' }).click();
  await expect(first.getByText('Your camera is loaded')).toBeVisible();
  await first.close();

  const second = await newHostPage(browser);
  await openLink(second, link);
  await expect(second.getByText('That link was already used or has expired')).toBeVisible();
  await openLink(second, await askForLink(second));
  await expectFilledIn(second, title);

  // Starting another event does not begin with this couple's names.
  await second.getByRole('link', { name: 'New event' }).click();
  await expect(second.getByLabel('Names or event title')).toHaveValue('');
  await second.close();
});

test('a pass chosen after asking for a sign-in link is not forgotten', async ({ browser }) => {
  const page = await newHostPage(browser);
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in' }).first().click();
  await askForLink(page);
  await page.getByRole('banner').getByRole('link').click();
  await page.waitForURL(/\/$/);
  await page.getByRole('region', { name: 'Weekend Estate' }).getByRole('link', { name: 'Set up your event' }).click();
  await page.waitForURL(/\/sign-in\?next=.*pro/);
  await openLink(page, await askForLink(page));
  await page.waitForURL('**/dashboard/new?pass=pro');

  // Names in another alphabet keep a readable link while they are being typed.
  await page.getByLabel('Names or event title').fill('ياسمين & سامي');
  await expect(page.getByLabel('Guest link')).toHaveValue('our-wedding');
  await page.close();
});

test('a sign-in address never leads to another website', async ({ browser }) => {
  const page = await newHostPage(browser);
  await page.goto('/sign-in');
  await openLink(page, await askForLink(page));
  await page.waitForURL('**/dashboard');
  await page.goto('/sign-in?next=/%09/evil.example/login');
  await expect(page.getByRole('link', { name: 'New event' }).first()).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/dashboard');
  await page.close();
});
