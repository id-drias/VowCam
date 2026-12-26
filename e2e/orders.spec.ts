import { expect, test, type Page } from '@playwright/test';
import { createEvent, expectNoPageErrors, newHostPage, newPhone, openCamera, serverState, shoot, signInAsHost } from './helpers';

let host: Page;

test.beforeAll(async ({ browser }) => {
  host = await newHostPage(browser);
  await signInAsHost(host);
});
test.afterAll(() => host.close());
test.afterEach(expectNoPageErrors);

test('a buyer sees everything before paying, has to tick both boxes, and can withdraw in two steps', async () => {
  const event = await createEvent(host, { title: `Nora & Sami ${Date.now()}` });
  await host.goto(`/dashboard/events/${event.id}/pass`);
  await host.getByRole('link', { name: 'Upgrade for €39' }).click();
  await expect(host.getByRole('heading', { name: 'Your order' })).toBeVisible();
  for (const text of ['Signature', event.title, 'nothing is added at checkout', 'You can withdraw within 14 days', 'Sold by']) await expect(host.getByRole('main')).toContainText(text);

  // Nothing is ticked for the buyer, and the button does nothing until they do.
  const [terms, start] = [host.getByRole('checkbox', { name: /accept the terms/ }), host.getByRole('checkbox', { name: /start my pass right away/ })];
  for (const box of [terms, start]) await expect(box).not.toBeChecked();
  const order = host.getByRole('button', { name: 'Order and pay €39' });
  await order.click();
  await host.getByText('I have read and accept the terms').click();
  await order.click();
  await expect(order).toBeVisible();
  // The server insists as well.
  await start.evaluate((box: HTMLInputElement) => box.removeAttribute('required'));
  await order.click();
  await expect(host.getByRole('main').getByRole('alert')).toHaveText('Please tick both boxes to order.');

  await host.getByText('I have read and accept the terms').click();
  await host.getByText('Please start my pass right away').click();
  await order.click();
  await host.getByRole('button', { name: 'Pretend to pay' }).click();
  await expect(host.getByText('This event has the Signature pass. We have emailed you')).toBeVisible();

  await host.getByRole('contentinfo').getByRole('link', { name: 'Withdraw from a contract' }).click();
  await host.getByRole('listitem').filter({ hasText: event.title }).getByRole('link', { name: 'Withdraw from contract here' }).click();
  await expect(host.getByText('You get all of it back, €39')).toBeVisible();
  await host.getByLabel('Your name').fill('Nora Benali');
  await host.getByLabel('Email for the confirmation').fill('nora@example.com');
  await host.getByRole('button', { name: 'Confirm withdrawal' }).click();
  await expect(host.getByText('We received your withdrawal.')).toBeVisible();
  await expect(host.getByRole('listitem').filter({ hasText: event.title })).toContainText('and refunded');
  await host.goto(`/dashboard/events/${event.id}/pass`);
  await expect(host.getByText('This event has the Intimate pass')).toBeVisible();
});

test('once photos have arrived, the refund is for a person to work out', async ({ browser }) => {
  const event = await createEvent(host, { pass: '€69', title: `Used ${Date.now()}` });
  const { context, page } = await newPhone(browser);
  await openCamera(page, event);
  await shoot(page);
  await expect.poll(async () => (await serverState(page, event)).mediaCount, { timeout: 20_000 }).toBe(1);
  await context.close();

  await host.goto('/dashboard/orders');
  await host.getByRole('listitem').filter({ hasText: event.title }).getByRole('link', { name: 'Withdraw from contract here' }).click();
  await expect(host.getByText('we may keep a fair share')).toBeVisible();
  await host.getByLabel('Your name').fill('Tom');
  await host.getByRole('button', { name: 'Confirm withdrawal' }).click();
  await expect(host.getByRole('listitem').filter({ hasText: event.title })).toContainText('We are working out your refund');
});

test('a French buyer orders and withdraws in French, and can switch to English', async ({ browser }) => {
  const page = await newHostPage(browser, 'fr-FR');
  await signInAsHost(page);
  const event = await createEvent(page, { title: `Zoé & Sami ${Date.now()}` });
  await page.goto(`/dashboard/events/${event.id}/pass`);
  await expect(page).toHaveTitle(/^Formule de l’événement/);
  await expect(page.getByRole('heading', { name: 'Week-end au domaine' })).toBeVisible();
  await page.getByRole('link', { name: 'Choisir pour 39 €' }).click();

  const main = page.getByRole('main');
  await expect(page.getByRole('heading', { name: 'Votre commande' })).toBeVisible();
  for (const text of ['150 invités', 'Prix total', '39 €', '« Renoncer au contrat ici »', 'Vendu par']) await expect(main).toContainText(text);
  // A box ticked in one language is not a yes to the other.
  await page.getByText('J’ai lu et j’accepte les conditions générales').click();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Your order' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /accept the terms/ })).not.toBeChecked();
  await page.getByRole('button', { name: 'Français' }).click();

  const [terms] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'Lire les conditions générales' }).click()]);
  await expect(terms.getByRole('heading', { level: 1 })).toHaveText('Conditions générales');
  await expect(terms.getByRole('heading', { name: 'Changer d’avis' })).toBeVisible();
  await terms.close();

  await page.getByText('J’ai lu et j’accepte les conditions générales').click();
  await page.getByText('Je demande que ma formule commence tout de suite').click();
  await page.getByRole('button', { name: 'Commander et payer 39 €' }).click();
  await page.getByRole('button', { name: 'Pretend to pay' }).click();
  await expect(page.getByText('Cet événement a la formule Signature. Nous vous avons envoyé')).toBeVisible();

  await page.getByRole('contentinfo').getByRole('link', { name: 'Renoncer à un contrat' }).click();
  await page.getByRole('link', { name: 'Renoncer au contrat ici' }).click();
  await expect(page.getByText('Nous vous remboursons tout, soit 39 €')).toBeVisible();
  await page.getByLabel('Votre nom').fill('Zoé Martin');
  await page.getByRole('button', { name: 'Confirmer la rétractation' }).click();
  await expect(page.getByText('Nous avons reçu votre rétractation.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: event.title })).toContainText('commande remboursée');
  await page.close();
});
