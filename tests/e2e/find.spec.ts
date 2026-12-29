import { readFileSync } from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { drawn, GP_FILE } from './helpers';

const RESULTS = 'https://gprotab.net/en/search?type=song&q=';

/** Stops the tablature site at the network edge, and notes each request that would have reached it. */
async function stopSite(context: BrowserContext) {
  const asked: { url: string; type: string; referer?: string }[] = [];
  await context.route(/gprotab\.net/, (route) => {
    const request = route.request();
    asked.push({ url: request.url(), type: request.resourceType(), referer: request.headers().referer });
    return route.fulfill({ contentType: 'text/html', body: '<title>results</title>' });
  });
  return asked;
}

const field = (page: Page) => page.getByLabel('Song or artist');
const steps = (page: Page) => page.getByRole('dialog', { name: 'How to get a song' });
const box = (page: Page) => page.getByTestId('drop-box');

/** Drops a file on an element, the way a visitor does. */
async function dropOn(page: Page, target: ReturnType<typeof box>, name: string, content: Buffer) {
  const data = await page.evaluateHandle(
    ([fileName, base64]) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], fileName));
      return transfer;
    },
    [name, content.toString('base64')],
  );
  await target.dispatchEvent('dragover', { dataTransfer: data });
  await expect(page.getByText('Drop the file to open it')).toBeVisible();
  await target.dispatchEvent('drop', { dataTransfer: data });
}

test('a search opens the site in a new tab, with the steps the first time only', async ({ page, context }) => {
  const asked = await stopSite(context);
  await page.goto('./');
  await field(page).fill('Déjà vu & "more" #1');
  await page.getByRole('button', { name: 'Search GProTab' }).click();
  await expect(steps(page).getByRole('listitem')).toHaveCount(3);
  await page.screenshot({ path: 'screenshots/search-steps.png' });
  expect(context.pages(), 'no tab before the steps are read').toHaveLength(1);

  // Closing the steps is not a search: they come back.
  await steps(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(box(page)).toContainText('Drop a Guitar Pro file here, or press to choose one');
  await field(page).press('Enter');
  const [first] = await Promise.all([context.waitForEvent('page'), steps(page).getByRole('button', { name: 'Open GProTab' }).click()]);
  await expect(first).toHaveURL(`${RESULTS}D%C3%A9j%C3%A0%20vu%20%26%20%22more%22%20%231`);
  expect(await first.evaluate(() => window.opener)).toBeNull();
  await first.close();
  await expect(steps(page)).toHaveCount(0);
  await expect(box(page)).toContainText('Waiting for your file from GProTab');
  await page.screenshot({ path: 'screenshots/search-waiting.png' });

  await page.reload();
  await field(page).fill('Eagles');
  await page.getByLabel('Search by').selectOption('artist');
  const [second] = await Promise.all([context.waitForEvent('page'), field(page).press('Enter')]);
  await expect(second).toHaveURL('https://gprotab.net/en/search?type=artist&q=Eagles');
  await expect(steps(page)).toHaveCount(0);

  // Only the two new tabs reached the site. The page itself asked nothing, and did not say who it is.
  expect(asked.map(({ type, referer }) => [type, referer])).toEqual([['document', undefined], ['document', undefined]]);
});

test('a search made while the steps are closing shows them again', async ({ page, context }) => {
  await stopSite(context);
  await page.goto('./');
  await field(page).fill('Eagles');
  await field(page).press('Enter');
  await expect(steps(page)).toBeVisible();
  // In one script, the new search always comes before the late "close" event of the first steps.
  await page.evaluate(async () => {
    const dialog = document.querySelector('dialog')!;
    const closed = new Promise((done) => dialog.addEventListener('close', done));
    dialog.querySelector('button')!.click();
    document.querySelector<HTMLFormElement>('form[role="search"]')!.requestSubmit();
    await closed;
  });
  await expect(steps(page)).toBeVisible();
  const [site] = await Promise.all([context.waitForEvent('page'), steps(page).getByRole('button', { name: 'Open GProTab' }).click()]);
  await expect(site).toHaveURL('https://gprotab.net/en/search?type=song&q=Eagles');
  await expect(steps(page)).toHaveCount(0);
});

test('empty words do nothing, and the steps can be read at any time', async ({ page, context }) => {
  const asked = await stopSite(context);
  await page.goto('./');
  await field(page).fill('   ');
  await field(page).press('Enter');
  await page.getByRole('button', { name: 'Search GProTab' }).click();
  await expect(steps(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'How does this work?' }).click();
  await expect(steps(page).getByRole('listitem')).toHaveCount(3);
  await expect(steps(page).getByRole('button', { name: 'Open GProTab' })).toHaveCount(0);
  await steps(page).getByRole('button', { name: 'Close' }).click();
  await expect(steps(page)).toHaveCount(0);
  expect(context.pages()).toHaveLength(1);
  expect(asked).toEqual([]);
});

test('a file dropped on the box opens', async ({ page }) => {
  await page.goto('./');
  await dropOn(page, box(page), 'twelve-bar-errand.gp', readFileSync(GP_FILE));
  await drawn(page);
  await expect(page.getByRole('heading', { name: 'Twelve Bar Errand' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to the library' }).click();
  await expect(page.getByTestId('songs').getByRole('listitem')).toHaveCount(1);
});

test('a file dropped elsewhere on the page opens', async ({ page }) => {
  await page.goto('./');
  await dropOn(page, page.locator('footer'), 'twelve-bar-errand.gp', readFileSync(GP_FILE));
  await drawn(page);
});

for (const way of ['click', 'keyboard'] as const) {
  test(`a file chosen by ${way} opens`, async ({ page }) => {
    await page.goto('./');
    const choose = async () => {
      if (way === 'click') return box(page).click();
      await page.getByLabel('Search by').focus();
      for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
      await expect(page.getByLabel('Choose a Guitar Pro file')).toBeFocused();
      await page.keyboard.press('Enter');
    };
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), choose()]);
    await chooser.setFiles(GP_FILE);
    await drawn(page);
  });
}

test('a bad file dropped on the box is explained', async ({ page }) => {
  await page.goto('./');
  await dropOn(page, box(page), 'cut.gp', readFileSync(GP_FILE).subarray(0, 3000));
  await expect(page.getByRole('alert')).toContainText('“cut.gp” could not be read as a tablature.');
  await expect(page.getByText('No songs yet.')).toBeVisible();
  await expect(box(page)).toBeVisible();
});

for (const [name, width, height] of [
  ['a computer', 1280, 800],
  ['a phone', 390, 844],
  ['a phone with the browser bars', 390, 664],
] as const) {
  test(`the search and the whole box are seen without scrolling on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('./');
    await expect(field(page)).toBeInViewport({ ratio: 1 });
    await expect(box(page)).toBeInViewport({ ratio: 1 });
    // The library scrolls inside the page, so both are measured.
    const sideways = () => page.evaluate(() => Math.max(...[document.documentElement, document.querySelector('.library')!].map((el) => el.scrollWidth - el.clientWidth)));
    expect(await sideways()).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'How does this work?' }).click();
    await expect(steps(page)).toBeInViewport({ ratio: 1 });
    expect(await sideways()).toBeLessThanOrEqual(0);
    if (height === 844) await page.screenshot({ path: 'screenshots/search-steps-phone.png' });
  });
}
