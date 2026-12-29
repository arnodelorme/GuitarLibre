import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { drawn, GP_FILE, openDemo, tick } from './helpers';

test('keeps the song, its track, speed and position after a reload', async ({ page }) => {
  await openDemo(page, /Twelve Bar Errand/);
  await page.getByLabel('Track shown').selectOption({ label: 'Bass' });
  await page.getByLabel('Speed', { exact: true }).selectOption('0.7');
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('bar')).toHaveText('Bar 7 / 12');
  await page.waitForTimeout(3300);
  await page.reload();
  await drawn(page);
  await expect(page.getByLabel('Track shown')).toHaveValue('2');
  await expect(page.getByLabel('Speed', { exact: true })).toHaveValue('0.7');
  await expect(page.getByTestId('bar')).toHaveText('Bar 7 / 12');

  await page.getByRole('link', { name: 'Back to the library' }).click();
  await page.getByRole('button', { name: 'Favorite: Twelve Bar Errand' }).click();
  await expect(page.getByRole('button', { name: 'Favorite: Twelve Bar Errand' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Favorite: Twelve Bar Errand' })).toHaveAttribute('aria-pressed', 'true');
});

test('finds, sorts and deletes songs', async ({ page }) => {
  await openDemo(page, /Rain on the Skylight/);
  await openDemo(page, /Two String Walk/);
  await page.goto('./');
  const titles = page.getByTestId('songs').locator('strong');
  await expect(titles).toHaveText(['Two String Walk', 'Rain on the Skylight']);
  await page.getByLabel('Sort songs').selectOption('title');
  await expect(titles).toHaveText(['Rain on the Skylight', 'Two String Walk']);
  await page.getByLabel('Search your songs').fill('WALK');
  await expect(titles).toHaveText(['Two String Walk']);
  await page.getByRole('button', { name: 'Delete Two String Walk' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(titles).toHaveText(['Two String Walk']);
  await page.getByRole('button', { name: 'Delete Two String Walk' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No song matches.')).toBeVisible();
  await page.reload();
  await expect(titles).toHaveText(['Rain on the Skylight']);
});

test('explains bad files and goes on working', async ({ page }) => {
  await page.goto('./');
  const input = page.locator('header input[type=file]');
  const good = readFileSync(GP_FILE);
  await input.setInputFiles([
    { name: 'empty.gp', mimeType: '', buffer: Buffer.alloc(0) },
    { name: 'cut.gp', mimeType: '', buffer: good.subarray(0, 3000) },
    { name: '<img src=x onerror=alert(1)>.gp5', mimeType: '', buffer: Buffer.from('not music at all') },
    { name: 'huge.gp', mimeType: '', buffer: Buffer.alloc(26 * 1024 * 1024, 1) },
  ]);
  await expect(page.getByRole('alert')).toHaveCount(4);
  await expect(page.getByText('“empty.gp” is empty.')).toBeVisible();
  await expect(page.getByText('“cut.gp” could not be read as a tablature.')).toBeVisible();
  await expect(page.getByText('“<img src=x onerror=alert(1)>.gp5” could not be read')).toBeVisible();
  await expect(page.getByText('“huge.gp” is larger than 25 MB')).toBeVisible();
  await expect(page.getByText('No songs yet.')).toBeVisible();
  await input.setInputFiles(GP_FILE);
  await drawn(page);
});

test('saves a backup and restores it', async ({ page }, info) => {
  await openDemo(page, /Rain on the Skylight/);
  await page.getByLabel('Speed', { exact: true }).selectOption('0.6');
  await page.getByRole('link', { name: 'Back to the library' }).click();
  await page.getByRole('button', { name: 'Favorite: Rain on the Skylight' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save a backup' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^guitarlibre-backup-\d{4}-\d\d-\d\d\.json$/);
  const file = info.outputPath('backup.json');
  await download.saveAs(file);

  await page.getByRole('button', { name: 'Delete Rain on the Skylight' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No songs yet.')).toBeVisible();

  const damaged = readFileSync(file, 'utf8').replace(/"file":"..../, '"file":"AAAA');
  await page.getByTestId('restore').setInputFiles({ name: 'damaged.json', mimeType: 'application/json', buffer: Buffer.from(damaged) });
  await expect(page.getByText('Song 1 of this backup is damaged, so nothing was restored.')).toBeVisible();
  await expect(page.getByText('No songs yet.')).toBeVisible();

  await page.getByTestId('restore').setInputFiles(file);
  await page.getByRole('dialog').getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByRole('button', { name: 'Favorite: Rain on the Skylight' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: /Rain on the Skylight/ }).click();
  await drawn(page);
  await expect(page.getByLabel('Speed', { exact: true })).toHaveValue('0.6');
  expect(await tick(page)).toBe(0);
});

test('says so when a song is not in the library', async ({ page }) => {
  await page.goto(`./#/song/${'0'.repeat(64)}`);
  await expect(page.getByRole('alert')).toContainText('not in the library');
});
