import { expect, test, type Page } from '@playwright/test';
import { goOffline } from './fakeYouTube';
import { drawn, loudness, openDemo, pace, tapSound, tick } from './helpers';

const VIDEO = 'TESTVIDEO01';
/** Rain on the Skylight: 84 beats of 960 ticks per minute. */
const TICKS_PER_SECOND = 1344;

interface FakeVideo {
  now(): number;
  state: number;
  rate: number;
  log: string[];
  base: number;
  playVideo(): void;
  pauseVideo(): void;
}
type FakeWindow = Window & { __video: FakeVideo };

const videoTime = (page: Page) => page.evaluate(() => (window as unknown as FakeWindow).__video.now());
const videoState = (page: Page) => page.evaluate(() => (window as unknown as FakeWindow).__video.state);
const user = (page: Page, action: 'playVideo' | 'pauseVideo') => page.evaluate((name) => (window as unknown as FakeWindow).__video[name](), action);

async function addVideo(page: Page, address: string) {
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByLabel('Add a YouTube video').fill(address);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
}

async function withVideo(page: Page) {
  await openDemo(page, /Rain on the Skylight/);
  await addVideo(page, `https://www.youtube.com/watch?v=${VIDEO}`);
  await expect(page.getByTestId('video')).toHaveText(`video ${VIDEO}`);
  await expect(page.getByText('Loading the video…')).toHaveCount(0);
}

/** Difference between the tablature and the video, in seconds of the score. */
async function gap(page: Page, offset: number) {
  const [video, now] = await page.evaluate(() => [
    (window as unknown as FakeWindow).__video.now(),
    Number((document.querySelector('.seek') as HTMLInputElement).value),
  ]);
  return Math.abs(video - offset - now / TICKS_PER_SECOND);
}

test('the video leads the tablature, with an offset, and is the only sound', async ({ page }) => {
  await tapSound(page);
  await goOffline(page);
  await withVideo(page);
  await page.getByLabel('Bar 1 starts in the video at').fill('3.5');
  await page.getByLabel('Bar 1 starts in the video at').press('Enter');

  await page.locator('.play').click();
  await expect.poll(() => videoState(page)).toBe(1);
  await expect.poll(() => tick(page)).toBeGreaterThan(1500);
  expect(await videoTime(page)).toBeGreaterThan(4);
  expect(await page.evaluate(() => (window as unknown as FakeWindow).__video.log[0]), 'starts at bar 1').toBe('seek 3.50');
  for (let i = 0; i < 8; i++) {
    expect(await gap(page, 3.5)).toBeLessThan(0.3);
    await page.waitForTimeout(150);
  }
  expect(await loudness(page), 'the synthesizer is silent').toBe(0);

  // Pause and play from the video itself.
  await user(page, 'pauseVideo');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await user(page, 'playVideo');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();

  // Moving in the tablature moves the video.
  await page.keyboard.press('Home');
  await expect.poll(() => videoTime(page)).toBeLessThan(5);
  await page.waitForTimeout(500);
  expect(await gap(page, 3.5)).toBeLessThan(0.3);

  // Slower: only speeds YouTube has.
  await page.getByLabel('Speed', { exact: true }).selectOption('0.5');
  await expect.poll(() => page.evaluate(() => (window as unknown as FakeWindow).__video.rate)).toBe(0.5);
  await page.waitForTimeout(400);
  const slow = await pace(page, 2000);
  expect(slow).toBeGreaterThan(TICKS_PER_SECOND * 0.4);
  expect(slow).toBeLessThan(TICKS_PER_SECOND * 0.6);

  // The offset is kept with the song.
  await page.reload();
  await drawn(page);
  await expect(page.getByTestId('video')).toHaveText(`video ${VIDEO}`);
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await expect(page.getByLabel('Bar 1 starts in the video at')).toHaveValue('3.50');

  // Back to the synthesizer: the video is gone and the sound is back.
  await page.getByLabel('Tablature sounds').check();
  await expect(page.getByTestId('video')).toHaveCount(0);
  await page.locator('.play').click();
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.005);
});

test('loops with a video', async ({ page }) => {
  await goOffline(page);
  await withVideo(page);
  await page.getByLabel('Last bar of the loop').fill('1');
  await page.getByLabel('Last bar of the loop').press('Enter');
  await page.getByRole('button', { name: 'Loop' }).click();
  await page.locator('.play').click();
  // One bar lasts 2.9 seconds.
  let highest = 0;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(200);
    highest = Math.max(highest, await videoTime(page));
  }
  expect(highest).toBeLessThan(3.6);
  expect(await videoState(page)).toBe(1);
  await expect(page.getByTestId('bar')).toHaveText('Bar 1 / 16');
});

test('opens again where the song was left, with its video', async ({ page }) => {
  await goOffline(page);
  await withVideo(page);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('bar')).toHaveText('Bar 5 / 16');
  await page.waitForTimeout(3300);
  await page.reload();
  await drawn(page);
  await expect(page.getByTestId('video')).toHaveText(`video ${VIDEO}`);
  await expect(page.getByTestId('bar')).toHaveText('Bar 5 / 16');
  await page.locator('.play').click();
  // Four bars at 84 beats per minute last 11.4 seconds.
  await expect.poll(() => videoTime(page)).toBeGreaterThan(11.4);
  await expect.poll(() => tick(page)).toBeGreaterThan(4 * 3840);
});

test('sets the offset from the video', async ({ page }) => {
  await goOffline(page);
  await withVideo(page);
  await user(page, 'playVideo');
  await expect.poll(() => videoTime(page)).toBeGreaterThan(1.5);
  await user(page, 'pauseVideo');
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Bar 1 starts now' }).click();
  const offset = Number(await page.getByLabel('Bar 1 starts in the video at').inputValue());
  expect(Math.abs(offset - (await videoTime(page)))).toBeLessThan(0.3);
  await expect(page.getByTestId('bar')).toHaveText('Bar 1 / 16');
  await expect.poll(() => tick(page)).toBeLessThan(200);
});

for (const [name, id, message] of [
  ['is gone', 'GONE0000000', 'This video is not available.'],
  ['cannot be embedded', 'NOEMBED0000', 'does not allow it to be played on other websites'],
] as const) {
  test(`plays its own sounds when the video ${name}`, async ({ page }) => {
    await tapSound(page);
    await goOffline(page);
    await openDemo(page, /Rain on the Skylight/);
    await addVideo(page, `https://youtu.be/${id}`);
    await expect(page.getByRole('alert')).toContainText(message);
    await page.locator('.play').click();
    await expect.poll(() => tick(page)).toBeGreaterThan(500);
    await expect.poll(() => loudness(page)).toBeGreaterThan(0.005);
  });
}

test('plays its own sounds when YouTube is blocked, and refuses other addresses', async ({ page }) => {
  await goOffline(page, 'blocked');
  await openDemo(page, /Rain on the Skylight/);
  await addVideo(page, 'https://example.com/watch?v=abc');
  await expect(page.getByRole('alert')).toHaveText('This is not the address of a YouTube video.');
  await page.getByLabel('Add a YouTube video').fill(`https://youtu.be/${VIDEO}`);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('The YouTube player could not be loaded.');
  await page.locator('.play').click();
  await expect.poll(() => tick(page)).toBeGreaterThan(500);
});
