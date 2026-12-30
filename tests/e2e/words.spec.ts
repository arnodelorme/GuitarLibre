import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { goOffline } from './fakeYouTube';
import { drawn, openDemo } from './helpers';

/** Words written over the notes of the track Voix, from bar 3. The page opens on the guitar. */
const VOICE_FILE = fileURLToPath(new URL('../fixtures/lantern-road.alphatex', import.meta.url));
const BAR = 3840;
/** 120 beats of 960 ticks per minute. */
const TICKS_PER_SECOND = 1920;

const now = (page: Page) => page.getByTestId('words-now');
const next = (page: Page) => page.getByTestId('words-next');
const button = (page: Page) => page.getByRole('button', { name: 'Words of the song' });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const shoot = (page: Page, name: string) => page.screenshot({ path: `screenshots/${name}.png` });

/** The choice as the browser has written it down. */
const storedChoice = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('guitarlibre');
        open.onerror = reject;
        open.onsuccess = () => {
          const read = open.result.transaction('settings').objectStore('settings').get('main');
          read.onerror = reject;
          read.onsuccess = () => {
            open.result.close();
            resolve((read.result as { showWords?: boolean } | undefined)?.showWords);
          };
        };
      }),
  );

async function openVoiceFile(page: Page) {
  await page.goto('./');
  await page.locator('input[type=file]').first().setInputFiles(VOICE_FILE);
  await drawn(page);
  await expect(page.getByLabel('Track shown').locator('option:checked')).toHaveText('Guitare');
}

/** The position and the line shown, read together, each time the line changes. */
async function follow(page: Page, until: number) {
  return page.evaluate(async (end) => {
    const seen: [number, string][] = [];
    for (;;) {
      const at = Number((document.querySelector('.seek') as HTMLInputElement).value);
      const line = document.querySelector('[data-testid="words-now"]')!.textContent!;
      if (seen.at(-1)?.[1] !== line) seen.push([at, line]);
      if (at >= end) return seen;
      await new Promise(requestAnimationFrame);
    }
  }, until);
}

test('the words follow the music on another track, playing and jumping', async ({ page }) => {
  await goOffline(page);
  await openVoiceFile(page);
  await expect(now(page)).toHaveText('♪');
  await expect(next(page)).toHaveText('Paper lanterns down the road');

  await page.keyboard.press('ArrowRight');
  await page.locator('.play').click();
  const seen = await follow(page, 6 * BAR);
  expect(seen.map(([, line]) => line)).toEqual(['♪', 'Paper lanterns down the road', 'swing above the rain', 'Sing it to the empty harbour lights']);
  // Each line starts on the second eighth of its bar.
  [2, 3, 5].forEach((bar, i) => expect(Math.abs(seen[i + 1][0] - bar * BAR - 480), `line ${i + 1}`).toBeLessThan(TICKS_PER_SECOND * 0.15));
  await page.locator('.play').click();

  // What looks like HTML stays text.
  await page.getByLabel('Position in the song').fill(String(6 * BAR + 1500));
  await expect(now(page)).toHaveText('<img src=x onerror=alert(1)> & on');
  await expect(page.locator('.words img')).toHaveCount(0);
  await expect(next(page)).toHaveText('Then carry me home');
  // Nothing is sung in the bars between.
  await page.getByLabel('Position in the song').fill(String(9 * BAR));
  await expect(now(page)).toHaveText('♪');
  await page.getByLabel('Position in the song').fill(String(10 * BAR + 600));
  await expect(now(page)).toHaveText('Then carry me home');
  await expect(next(page)).toHaveText('');
  await page.keyboard.press('Home');
  await expect(next(page)).toHaveText('Paper lanterns down the road');

  // The same words on the track that has them.
  await page.getByLabel('Track shown').selectOption('Voix');
  await drawn(page);
  await expect(next(page)).toHaveText('Paper lanterns down the road');
});

test('the words follow a video, with its start', async ({ page }) => {
  await goOffline(page);
  await openVoiceFile(page);
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByLabel('Add a YouTube video').fill('https://youtu.be/TESTVIDEO01');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByTestId('video')).toHaveText('video TESTVIDEO01');
  await expect(page.getByText('Loading the video…')).toHaveCount(0);
  await page.getByLabel('Bar 1 starts in the video at').fill('3.5');
  await page.getByLabel('Bar 1 starts in the video at').press('Enter');
  await page.getByLabel('Position in the song').fill(String(BAR));
  await page.locator('.play').click();
  await expect(now(page)).toHaveText('Paper lanterns down the road');
  const video = await page.evaluate(() => (window as unknown as { __video: { now(): number } }).__video.now());
  const sung = 3.5 + (2 * BAR + 480) / TICKS_PER_SECOND;
  expect(video, 'not before the line is sung in the video').toBeGreaterThan(sung - 0.3);
  expect(video).toBeLessThan(sung + 2);
  await expect(now(page)).toHaveText('swing above the rain');
  await page.locator('.play').click();
  await page.getByLabel('Position in the song').fill(String(10 * BAR + 600));
  await expect(now(page)).toHaveText('Then carry me home');
});

test('the button hides the words, and this is kept', async ({ page }) => {
  await openDemo(page, /Two String Walk/);
  await expect(now(page)).toHaveText('Two small strings walk along');
  await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
  await button(page).click();
  await expect(now(page)).toHaveCount(0);
  await expect.poll(() => storedChoice(page)).toBe(false);
  await page.reload();
  await drawn(page);
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(now(page)).toHaveCount(0);
  await button(page).click();
  await expect(now(page)).toBeVisible();
});

test('a song without words shows nothing more, and the details say so', async ({ page }) => {
  await openDemo(page, /Twelve Bar Errand/);
  await page.getByRole('button', { name: 'Details' }).click();
  await expect(page.getByTestId('has-words')).toHaveText('Words of the song: none in this file.');
  await expect(button(page)).toHaveCount(0);
  await expect(page.locator('.words')).toHaveCount(0);
  await openDemo(page, /Two String Walk/);
  await page.getByRole('button', { name: 'Details' }).click();
  await expect(page.getByTestId('has-words')).toHaveText('Words of the song: in the file, on the track “Melody”.');
});

for (const theme of ['light', 'dark'] as const) {
  for (const [size, width, height] of [
    ['desktop', 1280, 800],
    ['phone', 390, 844],
  ] as const) {
    test(`readable, ${size}, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize({ width, height });
      await openDemo(page, /Two String Walk/);
      await page.getByLabel('Track shown').selectOption('Chords');
      await drawn(page);
      await page.getByLabel('Position in the song').fill(String(4 * BAR + 100));
      await expect(now(page)).toHaveText('Past the old garden gate');
      await expect(next(page)).toHaveText('humming soft and low');
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const sheet = (await page.getByTestId('viewport').boundingBox())!;
      const strip = (await page.locator('.words').boundingBox())!;
      expect(strip.y, 'under the music, not over it').toBeGreaterThanOrEqual(sheet.y + sheet.height - 1);
      expect(sheet.height).toBeGreaterThan(400);
      await expect(page.locator('.play')).toBeInViewport({ ratio: 1 });
      await expect(button(page)).toBeInViewport({ ratio: 1 });
      await page.waitForTimeout(400);
      await shoot(page, `words-${size}-${theme}`);
      await button(page).click();
      await expect(now(page)).toHaveCount(0);
      await shoot(page, `words-${size}-${theme}-hidden`);
    });
  }
}
