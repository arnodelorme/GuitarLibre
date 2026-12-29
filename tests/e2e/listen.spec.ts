import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test as base, type Page } from '@playwright/test';
import { play } from '../signals/guitar';
import { wav } from '../signals/wav';
import { goOffline } from './fakeYouTube';
import { openDemo, tick } from './helpers';
import { hearItself } from './loopback';

const AUTOPLAY = '--autoplay-policy=no-user-gesture-required';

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

/** A guitar as Chromium's fake microphone. The file is played again and again. */
function fakeGuitar(name: string, pitches: number[]) {
  const folder = join(tmpdir(), 'guitarlibre-tests');
  mkdirSync(folder, { recursive: true });
  const path = join(folder, `${name}-${process.pid}.wav`);
  const plucks = pitches.map((midi, i) => ({ time: 0.1 + i * 0.6, midi, length: 0.55 }));
  writeFileSync(path, wav(48000, play(48000, pitches.length * 0.6 + 0.1, plucks, { snr: 40 })));
  return [AUTOPLAY, '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${path}`];
}

async function startListening(page: Page) {
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await page.getByRole('button', { name: 'Start listening' }).click();
  await expect(page.getByRole('button', { name: 'Stop listening' })).toBeVisible();
}

test.describe('with a guitar that plays one string', () => {
  test.use({ args: fakeGuitar('a-string', [45.1]) });

  test('shows the level, the note and how far it is out of tune', async ({ page }) => {
    await openDemo(page, /Two String Walk/);
    await startListening(page);
    await expect(page.getByTestId('heard-note')).toHaveText('A2');
    await expect(page.locator('.cents')).toHaveText(/^(9|10|11) cents high$/);
    await expect(page.getByText('Nearest: string 5.')).toBeVisible();
    await expect.poll(async () => Number(await page.getByRole('meter').getAttribute('aria-valuenow'))).toBeGreaterThan(-40);
    await expect(page.getByLabel('Input', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Stop listening' }).click();
    await expect(page.getByRole('meter')).toHaveCount(0);
    await expect(page.getByRole('img', { name: 'The microphone is on' })).toHaveCount(0);
  });

  test('judges notes while a video leads', async ({ page }) => {
    await goOffline(page);
    await openDemo(page, /Two String Walk/);
    await page.getByRole('button', { name: 'Video', exact: true }).click();
    await page.getByLabel('Add a YouTube video').fill('https://youtu.be/TESTVIDEO01');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByTestId('video')).toHaveText('video TESTVIDEO01');
    await startListening(page);
    await expect(page.getByRole('button', { name: 'Wait for each note' })).toBeDisabled();
    await page.locator('.play').click();
    // The guitar plays another tune, so nothing can be right.
    await expect.poll(() => page.locator('.marks .mark').count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(8);
    await expect(page.locator('.marks .mark.right')).toHaveCount(0);
  });
});

test.describe('with a guitar that plays the first notes and one wrong note', () => {
  // The tune starts with E4 F4 G4 F4. The first sound is one fret below the E.
  test.use({ args: fakeGuitar('first-notes', [63, 64, 65, 67, 65]) });

  test('waits for each note, and colors right and wrong ones', async ({ page }) => {
    await openDemo(page, /Two String Walk/);
    await startListening(page);
    await page.getByRole('button', { name: 'Wait for each note' }).click();
    await expect(page.getByTestId('waiting')).toContainText('Play E4');
    await expect(page.locator('.marks .mark.wrong').first()).toBeVisible();
    // Bar 2 starts at tick 3840, after four right notes.
    await expect.poll(() => tick(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(3840);
    // Each note is marked on the staff and on the tablature.
    expect(await page.locator('.marks .mark.right').count()).toBeGreaterThanOrEqual(8);
    await expect(page.locator('.play')).toHaveAccessibleName('Play');
    // The wrong note comes back with each turn of the sound.
    await expect(page.locator('.marks .mark.wrong').first()).toBeVisible();
    await page.screenshot({ path: 'screenshots/listen-wait.png' });
    await page.getByRole('button', { name: 'Wait for each note' }).click();
    const stopped = await tick(page);
    await page.waitForTimeout(1500);
    expect(await tick(page)).toBe(stopped);
  });
});

test.describe('without the permission', () => {
  test.use({ args: [AUTOPLAY, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream=deny'] });

  test('explains it, and the tablature still plays', async ({ page }) => {
    await openDemo(page, /Two String Walk/);
    await page.getByRole('button', { name: 'Listen', exact: true }).click();
    await page.getByRole('button', { name: 'Start listening' }).click();
    await expect(page.getByRole('alert')).toContainText('The browser did not allow the microphone');
    await expect(page.getByRole('button', { name: 'Start listening' })).toBeEnabled();
    await page.locator('.play').click();
    await expect.poll(() => tick(page)).toBeGreaterThan(300);
  });
});

test('colors the notes of a good player, measures the delay and keeps the score', async ({ page }) => {
  await hearItself(page);
  await openDemo(page, /Two String Walk/);
  await page.getByRole('button', { name: 'Solo Melody' }).click();
  await startListening(page);
  expect(await page.evaluate(() => (window as unknown as { __asked: MediaStreamConstraints }).__asked)).toEqual({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  await page.getByRole('button', { name: 'Measure' }).click();
  await expect(page.getByText(/^Measured: \d+ ms\.$/)).toBeVisible();

  await page.getByLabel('Last bar of the loop').fill('3');
  await page.getByLabel('Last bar of the loop').press('Enter');
  await page.getByRole('button', { name: 'Loop' }).click();
  await page.locator('.play').click();
  await expect.poll(() => tick(page), { timeout: 20_000 }).toBeGreaterThan(9600);
  await page.screenshot({ path: 'screenshots/listen.png' });
  // Three bars at 76 beats per minute last 9.5 seconds. The score comes when the loop turns.
  await expect(page.getByTestId('scores').locator('li')).toHaveCount(1, { timeout: 25_000 });
  // Every note of the three bars was looked at, the first one included.
  const counted = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open('guitarlibre');
        open.onsuccess = () => {
          const all = open.result.transaction('songs').objectStore('songs').getAll();
          all.onsuccess = () => {
            const { right, offTime, wrong, missed, unsure } = all.result[0].scores[0];
            resolve(right + offTime + wrong + missed + unsure);
          };
        };
      }),
  );
  expect(counted).toBe(10);
  await page.locator('.play').click();
  const score = page.getByTestId('scores').locator('li').last();
  await expect(score).toContainText('Bars 1 to 3, speed 100%');
  expect(Number.parseInt((await score.textContent())!, 10)).toBeGreaterThanOrEqual(80);
  await expect(page.locator('.marks .mark.wrong')).toHaveCount(0);

  await page.reload();
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await expect(page.getByTestId('scores').locator('li').last()).toContainText('Bars 1 to 3');
});

test('can be cancelled while the browser waits for an answer', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise(() => undefined);
  });
  await openDemo(page, /Two String Walk/);
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await page.getByRole('button', { name: 'Start listening' }).click();
  await expect(page.getByText('asks about the microphone, allow it')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Start listening' })).toBeVisible();
});

test('says that chords are not judged', async ({ page }) => {
  await openDemo(page, /Rain on the Skylight/);
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await expect(page.getByTestId('judged')).toHaveText('Only single notes are checked: 105 of 121 on this track. Chords are shown, but not judged in this version.');
  await expect(page.getByText('Wear headphones')).toBeVisible();
});
