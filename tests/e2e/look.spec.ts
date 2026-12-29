import { expect, test, type Page } from '@playwright/test';
import { goOffline } from './fakeYouTube';
import { openDemo } from './helpers';

/** Pictures for the README and for reviews, kept as an artifact of the checks. */
const shoot = (page: Page, name: string) => page.screenshot({ path: `screenshots/${name}.png` });

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const theme of ['light', 'dark'] as const) {
  test(`desktop, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width: 1280, height: 800 });
    await openDemo(page, /Rain on the Skylight/);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(400);
    await shoot(page, `song-${theme}`);
    await page.goto('./');
    await expect(page.getByTestId('songs')).toBeVisible();
    await shoot(page, `library-${theme}`);
  });
}

test('phone, 390 pixels wide', async ({ page }) => {
  await goOffline(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shoot(page, 'library-phone');
  await openDemo(page, /Twelve Bar Errand/);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await expect(page.locator('.play')).toBeInViewport();
  const sheet = (await page.getByTestId('viewport').boundingBox())!;
  expect(sheet.height, 'room left for the music').toBeGreaterThan(400);
  await shoot(page, 'song-phone');

  await page.getByRole('button', { name: 'Tracks' }).click();
  await page.getByRole('button', { name: 'Mute Drums' }).click();
  await shoot(page, 'tracks-phone');
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start listening' })).toBeInViewport();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shoot(page, 'listen-phone');
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByLabel('Add a YouTube video').fill('https://youtu.be/TESTVIDEO01');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByLabel('Bar 1 starts in the video at')).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shoot(page, 'video-phone');
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  expect((await page.getByTestId('viewport').boundingBox())!.height).toBeGreaterThan(200);
});

test('the theme button changes the theme and it is kept', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: /^Theme/ }).click();
  await page.getByRole('button', { name: 'Theme: light' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
