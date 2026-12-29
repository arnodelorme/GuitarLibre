import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';

export const GP_FILE = fileURLToPath(new URL('../fixtures/twelve-bar-errand.gp', import.meta.url));

/** Listens to everything the page sends to the speakers. Call before opening the page. */
export async function tapSound(page: Page) {
  await page.addInitScript(() => {
    const taps: AnalyserNode[] = [];
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (args[0] instanceof AudioDestinationNode) {
        const tap = this.context.createAnalyser();
        tap.fftSize = 32768;
        connect.call(this, tap);
        taps.push(tap);
      }
      return connect.apply(this, args);
    } as typeof AudioNode.prototype.connect;
    Object.assign(window, {
      __loudness: () =>
        Math.max(
          0,
          ...taps.map((tap) => {
            const samples = new Float32Array(tap.fftSize);
            tap.getFloatTimeDomainData(samples);
            return Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
          }),
        ),
    });
  });
}

/** Root mean square of the last 0.7 seconds of sound. */
export const loudness = (page: Page) => page.evaluate(() => (window as unknown as { __loudness(): number }).__loudness());

export async function openDemo(page: Page, name: RegExp) {
  await page.goto('./');
  await page.getByRole('button', { name }).click();
  await drawn(page);
}

export async function drawn(page: Page) {
  await expect(page.locator('.surface svg').first()).toBeVisible();
  await expect(page.locator('.play')).toBeEnabled();
  await expect(page.locator('.sheet-message')).toHaveCount(0);
}

export const tick = async (page: Page) => Number(await page.getByLabel('Position in the song').inputValue());

/** Where the cursor is drawn, in page pixels. */
export const cursorX = async (page: Page) => (await page.locator('.at-cursor-beat').boundingBox())?.x ?? -1;

/** Ticks played per second, measured over a while. */
export async function pace(page: Page, ms: number) {
  const read = () => page.evaluate(() => [performance.now(), Number((document.querySelector('.seek') as HTMLInputElement).value)]);
  const [t0, a] = await read();
  await page.waitForTimeout(ms);
  const [t1, b] = await read();
  return ((b - a) / (t1 - t0)) * 1000;
}
