import { expect, test, type Page } from '@playwright/test';
import { perform, tracksOf } from '../signals/tunes';
import { giveSound, goOffline } from './fakeYouTube';
import { openDemo, tick } from './helpers';
import { hearItself } from './loopback';

const loopButton = (page: Page) => page.getByRole('button', { name: 'Loop', exact: true });

/** A point just before the place where a click moves the cursor to another beat, or to another bar. */
async function edge(page: Page, of: 'beat' | 'bar') {
  const box = (await page.locator('.surface').boundingBox())!;
  const y = box.y + 200;
  // A video that does not play tells its position only four times a second.
  const patience = (await page.getByTestId('video').count()) > 0 ? 320 : 80;
  const at = async (x: number) => {
    await page.mouse.click(x, y);
    await page.waitForTimeout(patience);
    return of === 'beat' ? tick(page) : page.getByTestId('bar').textContent();
  };
  let x = box.x + 200;
  await at(x);
  await page.waitForTimeout(500);
  const first = await at(x);
  for (const step of [24, 4]) {
    while (x < box.x + 700 && (await at(x + step)) === first) x += step;
  }
  if (x >= box.x + 700) throw new Error(`No other ${of} found`);
  return { x, y };
}

async function slide(page: Page, from: { x: number; y: number }, by: number) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by, from.y, { steps: 4 });
  await page.mouse.up();
}

/** Plays past the end of the bar, and counts how often the music jumped back. */
async function plays(page: Page) {
  await page.getByLabel('Speed', { exact: true }).selectOption('1.5');
  const start = await tick(page);
  if (await page.getByRole('button', { name: 'Play', exact: true }).isVisible()) await page.locator('.play').click();
  let last = start;
  let back = 0;
  await expect
    .poll(
      async () => {
        const now = await tick(page);
        // A bar has 3840 ticks. The first moments of a video may correct the cursor by a little.
        if (now < last - 1000) back += 1;
        last = now;
        return back > 0 || now > start + 5000;
      },
      { intervals: [100], timeout: 20_000 },
    )
    .toBe(true);
  expect(back, 'jumps back').toBe(0);
  await expect(loopButton(page)).toHaveAttribute('aria-pressed', 'false');
}

async function addVideo(page: Page, id = 'dQw4w9WgXcQ') {
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByLabel('Add a YouTube video').fill(`https://youtu.be/${id}`);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByTestId('video')).toHaveText(`video ${id}`);
  await expect(page.getByText('Loading the video…')).toHaveCount(0);
}

for (const leader of ['the tablature sounds', 'a video']) {
  test.describe(`with ${leader}`, () => {
    test.beforeEach(async ({ page }) => {
      await goOffline(page);
      await openDemo(page, /Twelve Bar Errand/);
      if (leader === 'a video') await addVideo(page);
    });

    test('a click that slides to the next note does not loop', async ({ page }) => {
      const place = await edge(page, 'beat');
      await page.mouse.click(place.x, place.y);
      await page.waitForTimeout(200);
      const pressed = await tick(page);
      await page.keyboard.press('Home');
      await slide(page, place, 8);
      await expect.poll(() => tick(page)).toBe(pressed);
      await plays(page);
    });

    test('a click that slides over a bar line does not loop', async ({ page }) => {
      await slide(page, await edge(page, 'bar'), 8);
      await plays(page);
    });

    test('a drag inside one bar does not loop', async ({ page }) => {
      const box = (await page.locator('.surface').boundingBox())!;
      await slide(page, { x: box.x + 160, y: box.y + 200 }, 60);
      await plays(page);
    });

    test('a click that slides while the music plays does not loop', async ({ page }) => {
      const place = await edge(page, 'beat');
      await page.locator('.play').click();
      await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
      await page.waitForTimeout(600);
      await slide(page, place, 8);
      await plays(page);
    });
  });
}

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });
  test('a long press that slides a little does not loop', async ({ page }) => {
    await openDemo(page, /Twelve Bar Errand/);
    const { x, y } = await edge(page, 'beat');
    const session = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', by = 0) =>
      session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + by, y }] });
    await touch('touchStart');
    await page.waitForTimeout(700);
    for (const by of [5, 10, 14]) await touch('touchMove', by);
    await touch('touchEnd');
    await plays(page);
  });
});

test('plays on after the line-up with a video', async ({ page }) => {
  test.setTimeout(120_000);
  await hearItself(page);
  const tune = tracksOf('rain-on-the-skylight').flat();
  await giveSound(page, { RIGHTTUNE01: perform(tune, { offset: 2, tempo: 1, seconds: 60, snr: 25, sampleRate: 22050 }) });
  await goOffline(page);
  await openDemo(page, /Rain on the Skylight/);
  await addVideo(page, 'RIGHTTUNE01');
  await slide(page, await edge(page, 'beat'), 8);
  await page.getByRole('button', { name: 'Line up with the tablature' }).click();
  await expect(page.getByText('The video and the tablature are lined up.')).toBeVisible({ timeout: 60_000 });
  await plays(page);
});

test('a loop that is on stays through a click, says so, and is easy to stop', async ({ page }) => {
  await openDemo(page, /Twelve Bar Errand/);
  const box = (await page.locator('.surface').boundingBox())!;
  await slide(page, { x: box.x + 200, y: box.y + 200 }, 220);
  await expect(page.getByText('Bars 1 to 2 now repeat.')).toBeVisible();
  await expect(loopButton(page)).toHaveText('Loop is on');
  await page.screenshot({ path: 'screenshots/loop-on.png' });

  await slide(page, { x: box.x + 160, y: box.y + 200 }, 60);
  await expect(loopButton(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Last bar of the loop')).toHaveValue('2');

  await loopButton(page).click();
  await expect(loopButton(page)).toHaveText('Loop');
  await plays(page);

  // A loop is not kept from one visit to the next.
  await loopButton(page).click();
  await expect(loopButton(page)).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(loopButton(page)).toBeEnabled();
  await expect(loopButton(page)).toHaveAttribute('aria-pressed', 'false');
});
