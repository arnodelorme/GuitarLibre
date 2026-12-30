import { expect, type Page, test } from '@playwright/test';
import { bandSound, trueScore, type Band } from '../signals/longSong';
import { tracksOf } from '../signals/tunes';
import { giveSound, goOffline, type Answer } from './fakeYouTube';
import { drawn, openDemo, tick } from './helpers';
import { hearItself } from './loopback';

/** From the search to a cursor that stays in time: found, not lined up yet, lined up, followed, kept. */
test.setTimeout(240_000);

/** Rain on the Skylight: 84 beats of 960 ticks per minute. */
const TICKS_PER_SECOND = 1344;
const BAND: Band = { offset: 3.4, tempo: 0.98, drift: 0.02, period: 90, sampleRate: 22050, seconds: 55, drums: 1, voice: 0.5, snr: 20 };

const search: Answer = (url) => ({
  status: 200,
  body: { items: url.pathname.endsWith('/search') ? [{ id: { videoId: 'RIGHTTUNE01' }, snippet: { title: 'The right tune', channelTitle: 'Somebody' } }] : [] },
});

async function find(page: Page) {
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByText('Search with your own key').click();
  await page.getByLabel('Your YouTube Data API key').fill('a-key-made-for-the-tests');
  await page.getByRole('button', { name: 'Keep' }).click();
  await page.getByRole('button', { name: 'Find a video' }).click();
  await expect(page.getByTestId('video')).toHaveText('video RIGHTTUNE01');
}

/** Seconds between the cursor and the music, at the same moment. */
async function gap(page: Page) {
  const [video, now] = await page.evaluate(() => [
    (window as unknown as { __video: { now(): number } }).__video.now(),
    Number((document.querySelector('.seek') as HTMLInputElement).value),
  ]);
  return Math.abs(trueScore(video, BAND) - now / TICKS_PER_SECOND);
}

const kept = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ linedUp: boolean; points: { at: number; score: number }[] }>((resolve) => {
        const open = indexedDB.open('guitarlibre');
        open.onsuccess = () => {
          const all = open.result.transaction('songs').objectStore('songs').getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve(all.result.flatMap((song) => song.videos)[0]);
          };
        };
      }),
  );

test('leads from the search to a cursor that stays in time, and keeps it', async ({ page }) => {
  await hearItself(page);
  await giveSound(page, { RIGHTTUNE01: bandSound(tracksOf('rain-on-the-skylight').flat(), BAND) });
  await goOffline(page, 'works', search);
  await openDemo(page, /Rain on the Skylight/);
  await find(page);

  // Found, not lined up: the panel says so, with one main button.
  const panel = page.getByRole('region', { name: 'Line up' });
  await expect(panel).toContainText('This video is not lined up with the tablature yet.');
  await expect(page.locator('.panel .button.primary')).toHaveText(['Line up with the tablature']);
  await page.screenshot({ path: 'screenshots/video-not-lined-up.png' });

  // Play all the same: the page says what is wrong, also with the panel closed.
  await page.locator('.play').click();
  await expect(panel).toContainText('The cursor does not follow the music.');
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await expect(page.locator('.dock')).toContainText('The cursor does not follow the music');
  await expect(page.getByTestId('video'), 'the warning leaves the video in view').toBeVisible();
  await page.screenshot({ path: 'screenshots/video-play-not-lined-up.png' });

  await page.getByRole('button', { name: 'Line it up' }).click();
  await expect(page.getByText('The video and the tablature are lined up.')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText('This video is not lined up')).toHaveCount(0);
  await expect(page.getByText('Now press Play. The page keeps listening')).toBeVisible();
  await page.screenshot({ path: 'screenshots/video-followed.png' });

  // It goes on listening with the same permission, and finds more places on the way.
  const before = (await kept(page)).points.length;
  await page.locator('.play').click();
  await expect.poll(() => tick(page), { timeout: 60_000 }).toBeGreaterThan(36 * TICKS_PER_SECOND);
  const first = await gap(page);
  expect(await page.evaluate(() => (window as unknown as { __shared: number }).__shared), 'one permission').toBe(1);
  await expect.poll(async () => (await kept(page)).points.length).toBeGreaterThan(before);

  // Kept after a reload, where nothing is listened to.
  await page.reload();
  await drawn(page);
  expect((await kept(page)).linedUp).toBe(true);
  await expect(page.getByText('This video is not lined up')).toHaveCount(0);
  // It opens where the visitor left it. From bar 1, the cursor crosses the whole song again.
  await page.getByRole('button', { name: 'Back to the start' }).click();
  await expect.poll(() => tick(page)).toBeLessThan(TICKS_PER_SECOND);
  await page.locator('.play').click();
  await expect.poll(() => tick(page), { timeout: 60_000 }).toBeGreaterThan(20 * TICKS_PER_SECOND);
  const again = await gap(page);
  console.log(`cursor to music: ${first.toFixed(2)} s near the end of the first play, ${again.toFixed(2)} s after a reload`);
  expect(first).toBeLessThan(0.25);
  expect(again).toBeLessThan(0.25);
});

test('a correction by hand ends the listening and is not taken back', async ({ page }) => {
  await hearItself(page);
  await giveSound(page, { RIGHTTUNE01: bandSound(tracksOf('rain-on-the-skylight').flat(), BAND) });
  await goOffline(page, 'works', search);
  await openDemo(page, /Rain on the Skylight/);
  await find(page);
  await page.getByRole('button', { name: 'Line up with the tablature' }).click();
  await expect(page.getByText('Now press Play. The page keeps listening')).toBeVisible({ timeout: 90_000 });
  const field = page.getByLabel('Bar 1 starts in the video at');
  const found = Number(await field.inputValue());
  await page.getByRole('button', { name: 'Half a second later' }).click();
  await expect(field).toHaveValue((found + 0.5).toFixed(2));
  await expect(page.getByText('Now press Play. The page keeps listening')).toHaveCount(0);
  await page.locator('.play').click();
  await expect.poll(() => tick(page), { timeout: 60_000 }).toBeGreaterThan(20 * TICKS_PER_SECOND);
  await expect(field).toHaveValue((found + 0.5).toFixed(2));
});

test('setting bar 1 by hand is enough, without listening', async ({ page }) => {
  await goOffline(page, 'works', search);
  await openDemo(page, /Rain on the Skylight/);
  await find(page);
  await expect(page.getByText('This video is not lined up with the tablature yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Half a second later' }).click();
  await expect(page.getByText('This video is not lined up with the tablature yet.')).toHaveCount(0);
});
