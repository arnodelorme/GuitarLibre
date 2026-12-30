import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test as base, type Page } from '@playwright/test';
import { perform, tracksOf } from '../signals/tunes';
import { wav } from '../signals/wav';
import { giveSound, goOffline, type Answer } from './fakeYouTube';
import { drawn, openDemo, tick } from './helpers';
import { hearItself } from './loopback';

/** Tests that need another microphone start their own browser with these arguments. */
const test = base.extend<{ args: string[] }>({
  args: [[], { option: true }],
  page: async ({ args, page, playwright, baseURL }, provide) => {
    if (args.length === 0) return provide(page);
    const browser = await playwright.chromium.launch({ args });
    await provide(await browser.newPage({ baseURL }));
    await browser.close();
  },
});
test.setTimeout(120_000);

const OFFSET = 4.3;
const TEMPO = 0.97;
/** Rain on the Skylight: 84 beats of 960 ticks per minute. */
const TICKS_PER_SECOND = 1344;
const sound = (tune: Parameters<typeof tracksOf>[0], seconds: number, offset = OFFSET, tempo = TEMPO) =>
  perform(tracksOf(tune).flat(), { offset, tempo, seconds, snr: 25, sampleRate: 22050 });

const search: Answer = (url) => ({
  status: 200,
  body: {
    items: url.pathname.endsWith('/search')
      ? [
          { id: { videoId: 'WRONGTUNE01' }, snippet: { title: 'Another tune', channelTitle: 'Somebody' } },
          { id: { videoId: 'RIGHTTUNE01' }, snippet: { title: 'The right tune', channelTitle: 'Somebody else' } },
        ]
      : [],
  },
});

async function addVideo(page: Page, id: string) {
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByLabel('Add a YouTube video').fill(`https://youtu.be/${id}`);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByTestId('video')).toHaveText(`video ${id}`);
}

test('refuses a video of another tune, then lines up the next one by itself', async ({ page }) => {
  await hearItself(page);
  await giveSound(page, { WRONGTUNE01: sound('twelve-bar-errand', 28), RIGHTTUNE01: sound('rain-on-the-skylight', 60) });
  await goOffline(page, 'works', search);
  await openDemo(page, /Rain on the Skylight/);
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByText('Search with your own key').click();
  await page.getByLabel('Your YouTube Data API key').fill('a-key-made-for-the-tests');
  await page.getByRole('button', { name: 'Keep' }).click();
  await page.getByRole('button', { name: 'Find a video' }).click();
  await expect(page.getByTestId('video')).toHaveText('video WRONGTUNE01');

  await page.getByRole('button', { name: 'Line up with the tablature' }).click();
  await expect(page.getByText(/^Listening to the video: \d+ second/)).toBeVisible();
  await page.screenshot({ path: 'screenshots/video-listening.png' });
  await expect(page.getByRole('alert')).toContainText('The notes of this video do not seem to match the tablature.', { timeout: 60_000 });
  await expect(page.getByText('Try another video?')).toBeVisible();
  await page.screenshot({ path: 'screenshots/video-mismatch.png' });

  await page.getByRole('button', { name: 'Yes, try the next one' }).click();
  await expect(page.getByTestId('video')).toHaveText('video RIGHTTUNE01');
  await expect(page.getByText('The video and the tablature are lined up.')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('The recording is about 3', { exact: false })).toContainText('slower than the tablature');
  await page.screenshot({ path: 'screenshots/video-lined-up.png' });
  expect(await page.evaluate(() => (window as unknown as { __shared: number }).__shared), 'one permission for both videos').toBe(1);
  const offset = Number(await page.getByLabel('Bar 1 starts in the video at').inputValue());
  console.log(`line-up in the page: ${offset} s for ${OFFSET} s`);
  expect(Math.abs(offset - OFFSET)).toBeLessThan(0.2);
  await expect(page.locator('.choice'), 'the refused video is gone').toHaveCount(1);
  await expect(page.getByTestId('bar')).toHaveText('Bar 1 / 16');

  // It is kept, and the cursor follows the recording at its own tempo.
  await page.reload();
  await drawn(page);
  await page.locator('.play').click();
  await expect.poll(() => tick(page), { timeout: 30_000 }).toBeGreaterThan(8 * TICKS_PER_SECOND);
  const [video, now] = await page.evaluate(() => [
    (window as unknown as { __video: { now(): number } }).__video.now(),
    Number((document.querySelector('.seek') as HTMLInputElement).value),
  ]);
  expect(Math.abs((video - OFFSET) * TEMPO - now / TICKS_PER_SECOND)).toBeLessThan(0.4);
});

test('stops when the visitor cancels or pauses the video', async ({ page }) => {
  await hearItself(page);
  await giveSound(page, { RIGHTTUNE01: sound('rain-on-the-skylight', 30) });
  await goOffline(page);
  await openDemo(page, /Rain on the Skylight/);
  await addVideo(page, 'RIGHTTUNE01');
  const state = () => page.evaluate(() => (window as unknown as { __video: { state: number } }).__video.state);
  await page.getByRole('button', { name: 'Line up with the tablature' }).click();
  await expect(page.getByText(/^Listening to the video: \d+ second/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Line up with the tablature' })).toBeEnabled();
  await expect.poll(state).toBe(2);
  await page.getByRole('button', { name: 'Line up with the tablature' }).click();
  await expect(page.getByText(/^Listening to the video: \d+ second/)).toBeVisible();
  await page.evaluate(() => (window as unknown as { __video: { pauseVideo(): void } }).__video.pauseVideo());
  await expect(page.getByRole('alert')).toContainText('The video was paused, so the listening stopped.');
  await expect(page.getByLabel('Bar 1 starts in the video at')).toHaveValue('0.00');
});

test('stops listening when the video fails halfway, and offers the next one', async ({ page }) => {
  await hearItself(page);
  await giveSound(page, { WRONGTUNE01: sound('twelve-bar-errand', 28) });
  await goOffline(page, 'works', search);
  await openDemo(page, /Rain on the Skylight/);
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByText('Search with your own key').click();
  await page.getByLabel('Your YouTube Data API key').fill('a-key-made-for-the-tests');
  await page.getByRole('button', { name: 'Keep' }).click();
  await page.getByRole('button', { name: 'Find a video' }).click();
  await page.getByRole('button', { name: 'Line up with the tablature' }).click();
  await expect(page.getByText(/^Listening to the video: \d+ second/)).toBeVisible();
  await page.evaluate(() => (window as unknown as { __video: { fire(name: string, data: number): void } }).__video.fire('onError', 5));
  await expect(page.getByRole('alert')).toContainText('YouTube could not play this video.');
  await expect(page.getByText(/^Listening to the video/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Yes, try the next one' }).click();
  await expect(page.getByTestId('video')).toHaveText('video RIGHTTUNE01');
  await expect(page.getByText(/^Listening to the video: \d+ second/), 'without a new permission').toBeVisible();
});

/** The browser asks for the permission until the test gives it. */
async function holdPermission(page: Page) {
  await page.evaluate(() => {
    const devices = navigator.mediaDevices;
    const open = devices.getDisplayMedia.bind(devices);
    devices.getDisplayMedia = async (options) => {
      await new Promise<void>((resolve) => Object.assign(window, { __allow: resolve }));
      const stream = await open(options);
      Object.assign(window, { __given: stream });
      return stream;
    };
  });
  return () => page.evaluate(() => (window as unknown as { __allow(): void }).__allow());
}

test('gives up when another video is taken before the permission', async ({ page }) => {
  await hearItself(page);
  await giveSound(page, { RIGHTTUNE01: sound('rain-on-the-skylight', 30) });
  await goOffline(page);
  await openDemo(page, /Rain on the Skylight/);
  await addVideo(page, 'OTHERVIDEO1');
  const allow = await holdPermission(page);
  const start = page.getByRole('button', { name: 'Line up with the tablature' });
  await start.click();
  await expect(page.getByText('Waiting for your permission to hear the video…')).toBeVisible();
  await page.getByLabel('Add a YouTube video').fill('https://youtu.be/RIGHTTUNE01');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByTestId('video')).toHaveText('video RIGHTTUNE01');
  await expect(start).toBeEnabled();
  await allow();
  // The sound that comes too late is closed, and nothing waits for a video that is gone.
  const sharing = () => page.evaluate(() => (window as unknown as { __given?: MediaStream }).__given?.getAudioTracks().map((track) => track.readyState));
  await expect.poll(sharing).toEqual(['ended']);
  await expect(page.getByText(/^Waiting for the video to play/)).toHaveCount(0);
  await expect(start).toBeEnabled();

  await start.click();
  await expect(page.getByText('Waiting for your permission to hear the video…')).toBeVisible();
  await allow();
  await expect(page.getByText(/^Listening to the video: \d+ second/)).toBeVisible();
});

test('a search that ends during a line-up does not take the video away', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await hearItself(page);
  await giveSound(page, { RIGHTTUNE01: sound('rain-on-the-skylight', 30) });
  await goOffline(page, 'works', async (url) => {
    await held;
    return search(url);
  });
  await openDemo(page, /Rain on the Skylight/);
  await addVideo(page, 'RIGHTTUNE01');
  await page.getByText('Search with your own key').click();
  await page.getByLabel('Your YouTube Data API key').fill('a-key-made-for-the-tests');
  await page.getByRole('button', { name: 'Keep' }).click();
  await page.getByRole('button', { name: 'Find a video' }).click();
  await page.getByRole('button', { name: 'Line up with the tablature' }).click();
  await expect(page.getByText(/^Listening to the video: \d+ second/)).toBeVisible();
  release();
  await expect(page.getByTestId('found').getByRole('button')).toHaveCount(2);
  await expect(page.getByTestId('video')).toHaveText('video RIGHTTUNE01');
  await expect(page.getByText(/^Listening to the video: \d+ second/)).toBeVisible();
});

test('explains a tab shared without its sound, a refusal, and silence', async ({ page }) => {
  await hearItself(page);
  await giveSound(page, { QUIETVIDEO1: new Float32Array(22050 * 8) });
  await goOffline(page);
  await openDemo(page, /Rain on the Skylight/);
  await addVideo(page, 'QUIETVIDEO1');
  const start = page.getByRole('button', { name: /^(Line up with the tablature|Listen again)$/ });
  await start.click();
  await expect(page.getByRole('alert')).toContainText('No sound was heard.', { timeout: 40_000 });
  await page.getByRole('button', { name: 'Use the microphone and the speakers instead' }).click();
  await expect(page.getByRole('alert')).toContainText('Turn the speakers up', { timeout: 40_000 });
  await page.evaluate(() => {
    navigator.mediaDevices.getDisplayMedia = async () => document.createElement('canvas').captureStream(1);
  });
  await start.click();
  await expect(page.getByRole('alert')).toContainText('The tab was shared without its sound.');
  await page.evaluate(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      throw new DOMException('no', 'NotAllowedError');
    };
  });
  await start.click();
  await expect(page.getByRole('alert')).toContainText('The sound of this tab was not shared');
});

test.describe('with the microphone of Chromium, which hears another tune', () => {
  const folder = join(tmpdir(), 'guitarlibre-tests');
  mkdirSync(folder, { recursive: true });
  const path = join(folder, `other-tune-${process.pid}.wav`);
  writeFileSync(path, wav(48000, perform(tracksOf('twelve-bar-errand').flat(), { offset: 1, tempo: 1, seconds: 28, snr: 25, sampleRate: 48000 })));
  test.use({
    args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${path}`],
  });
  test('says that the notes do not match', async ({ page }) => {
    await giveSound(page, { SHORTVIDEO1: new Float32Array(22050 * 27) });
    await goOffline(page);
    await openDemo(page, /Rain on the Skylight/);
    await addVideo(page, 'SHORTVIDEO1');
    await page.getByRole('button', { name: 'Use the microphone and the speakers instead' }).click();
    await expect(page.getByRole('alert')).toContainText('do not seem to match the tablature', { timeout: 60_000 });
    await expect(page.getByText('paste the address of another video')).toBeVisible();
    await expect(page.getByLabel('Bar 1 starts in the video at')).toHaveValue('0.00');
  });
});
