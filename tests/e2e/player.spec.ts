import { expect, test } from '@playwright/test';
import { goOffline } from './fakeYouTube';
import { cursorX, drawn, GP_FILE, loudness, openDemo, pace, tapSound, tick } from './helpers';

test('imports a Guitar Pro file, draws it, plays it with sound and moves the cursor', async ({ page }) => {
  const asked = await goOffline(page);
  await tapSound(page);
  await page.goto('./');
  await page.locator('header input[type=file]').setInputFiles(GP_FILE);
  await drawn(page);
  await expect(page.getByRole('heading', { name: 'Twelve Bar Errand' })).toBeVisible();
  await expect(page.locator('.mixer li')).toHaveCount(4);
  expect(await loudness(page)).toBe(0);

  await page.locator('.play').click();
  await expect.poll(() => tick(page)).toBeGreaterThan(300);
  const before = await cursorX(page);
  await expect.poll(() => cursorX(page)).toBeGreaterThan(before + 20);
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.005);
  await expect(page.getByTestId('bar')).toHaveText('Bar 2 / 12', { timeout: 8000 });

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  const stopped = await tick(page);
  await page.waitForTimeout(400);
  expect(await tick(page)).toBe(stopped);
  expect(asked, 'nothing outside of the site was contacted').toEqual([]);
});

test('accepts a file dropped on the page', async ({ page }) => {
  await page.goto('./');
  const transfer = await page.evaluateHandle(async () => {
    const data = new DataTransfer();
    data.items.add(new File(['\\title "Dropped" \\tempo 90 :4 0.6 2.5 2.4 1.3 | 0.6.1'], 'dropped.alphatex'));
    return data;
  });
  await page.dispatchEvent('.app', 'dragover', { dataTransfer: transfer });
  await expect(page.getByText('Drop the file to open it')).toBeVisible();
  await page.dispatchEvent('.app', 'drop', { dataTransfer: transfer });
  await drawn(page);
  await expect(page.getByRole('heading', { name: 'Dropped' })).toBeVisible();
});

test('changes the speed', async ({ page }) => {
  await openDemo(page, /Rain on the Skylight/);
  await page.locator('.play').click();
  await expect.poll(() => tick(page)).toBeGreaterThan(200);
  const full = await pace(page, 2500);
  await page.getByLabel('Speed', { exact: true }).selectOption('0.5');
  await page.waitForTimeout(400);
  const half = await pace(page, 2500);
  // 84 beats of 960 ticks per minute.
  expect(full).toBeGreaterThan(1344 * 0.85);
  expect(full).toBeLessThan(1344 * 1.15);
  expect(half / full).toBeGreaterThan(0.4);
  expect(half / full).toBeLessThan(0.6);
});

test('loops the chosen bars', async ({ page }) => {
  await openDemo(page, /Twelve Bar Errand/);
  await page.getByLabel('Last bar of the loop').fill('3');
  await page.getByLabel('Last bar of the loop').press('Enter');
  await page.getByLabel('First bar of the loop').fill('3');
  await page.getByLabel('First bar of the loop').press('Enter');
  await page.getByRole('button', { name: 'Loop' }).click();
  await expect(page.getByTestId('bar')).toHaveText('Bar 3 / 12');
  await page.getByLabel('Speed', { exact: true }).selectOption('1.5');
  await page.locator('.play').click();
  const seen = new Set<string | null>();
  let returns = 0;
  let last = await tick(page);
  for (let i = 0; i < 50; i++) {
    await page.waitForTimeout(100);
    const now = await tick(page);
    if (now < last) returns += 1;
    last = now;
    seen.add(await page.getByTestId('bar').textContent());
  }
  expect([...seen]).toEqual(['Bar 3 / 12']);
  expect(returns).toBeGreaterThanOrEqual(2);
});

test('choosing bars with the mouse loops them', async ({ page }) => {
  await openDemo(page, /Twelve Bar Errand/);
  const box = (await page.locator('.surface').boundingBox())!;
  const y = box.y + 200;
  await page.mouse.move(box.x + 200, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 420, y, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Loop' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('First bar of the loop')).toHaveValue('1');
  await expect(page.getByLabel('Last bar of the loop')).toHaveValue('2');
});

test('mutes and solos tracks', async ({ page }) => {
  await tapSound(page);
  await openDemo(page, /Two String Walk/);
  await page.locator('.play').click();
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.005);
  await page.getByRole('button', { name: 'Mute Melody' }).click();
  await page.getByRole('button', { name: 'Mute Chords' }).click();
  await expect.poll(() => loudness(page), { timeout: 8000 }).toBeLessThan(0.0005);
  await page.getByRole('button', { name: 'Mute Melody' }).click();
  await expect.poll(() => loudness(page), { timeout: 8000 }).toBeGreaterThan(0.003);
  await page.getByRole('button', { name: 'Solo Chords' }).click();
  await expect.poll(() => loudness(page), { timeout: 8000 }).toBeLessThan(0.0005);
});

test('counts one bar before playing', async ({ page }) => {
  await tapSound(page);
  await openDemo(page, /Two String Walk/);
  await page.keyboard.press('c');
  await expect(page.getByRole('button', { name: 'Count-in' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  // Four beats at 76 per minute last 3.2 seconds.
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.001);
  expect(await tick(page)).toBe(0);
  await expect.poll(() => tick(page), { timeout: 8000 }).toBeGreaterThan(500);
});

test('obeys the keyboard', async ({ page }) => {
  await openDemo(page, /Twelve Bar Errand/);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('bar')).toHaveText('Bar 3 / 12');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('bar')).toHaveText('Bar 2 / 12');
  await page.keyboard.press('Home');
  await expect(page.getByTestId('bar')).toHaveText('Bar 1 / 12');
  await page.keyboard.press('-');
  await expect(page.getByLabel('Speed', { exact: true })).toHaveValue('0.95');
  await page.keyboard.press('l');
  await expect(page.getByRole('button', { name: 'Loop' })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.play').click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
});
