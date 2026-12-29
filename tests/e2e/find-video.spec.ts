import { expect, test, type Page } from '@playwright/test';
import { goOffline, type Answer } from './fakeYouTube';
import { openDemo } from './helpers';

const KEY = 'a-key-made-for-the-tests';
const RESULTS = [
  { videoId: 'FIRSTVIDEO1', title: 'Rain &amp; <img src=x onerror="window.__hacked=1"> &quot;live&quot;', channel: '<b>Strangers</b>', duration: 'PT3M7S' },
  { videoId: 'SECONDVIDEO', title: 'Rain, a lesson', channel: 'A teacher', duration: 'PT1H2M3S' },
  { videoId: 'not an id', title: 'Broken', channel: '', duration: '' },
];

export const answerWith =
  (videos: typeof RESULTS): Answer =>
  (url) => ({
    status: 200,
    body: {
      items: videos.map(({ videoId, title, channel, duration }) =>
        url.pathname.endsWith('/search')
          ? { id: { videoId }, snippet: { title, channelTitle: channel } }
          : { id: videoId, contentDetails: { duration } },
      ),
    },
  });

/** The shape of the errors of Google, as received on December 29, 2026. */
const refuse =
  (code: number, message: string, reason: string, detail: string): Answer =>
  () => ({ status: code, body: { error: { code, message, errors: [{ message, domain: 'global', reason }], details: [{ reason: detail }] } } });

const openVideoPanel = async (page: Page) => {
  await openDemo(page, /Rain on the Skylight/);
  await page.getByRole('button', { name: 'Video', exact: true }).click();
};

async function giveKey(page: Page) {
  await page.getByText('Search with your own key').click();
  await page.getByLabel('Your YouTube Data API key').fill(KEY);
  await page.getByRole('button', { name: 'Keep' }).click();
}

const searches = (asked: string[]) => asked.filter((address) => address.includes('/youtube/v3/search'));

test('finds videos from the title and the artist, takes the first, and lets the visitor take another', async ({ page }) => {
  const asked = await goOffline(page, 'works', answerWith(RESULTS));
  await openVideoPanel(page);
  await giveKey(page);
  await expect(page.getByLabel('Song to find on YouTube')).toHaveValue('GuitarLibre Rain on the Skylight');
  await page.getByRole('button', { name: 'Find a video' }).click();
  await expect(page.getByTestId('video')).toHaveText('video FIRSTVIDEO1');

  const results = page.getByTestId('found').getByRole('button');
  await expect(results).toHaveCount(2);
  await expect(results.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(results.nth(0)).toContainText('Rain & <img src=x onerror="window.__hacked=1"> "live"');
  await expect(results.nth(0)).toContainText('<b>Strangers</b> · 3:07');
  await expect(results.nth(1)).toContainText('A teacher · 1:02:03');
  expect(await page.evaluate(() => '__hacked' in window), 'a title is never HTML').toBe(false);
  await page.screenshot({ path: 'screenshots/video-found.png' });

  const sent = new URL(searches(asked)[0]).searchParams;
  expect(sent.get('q')).toBe('GuitarLibre Rain on the Skylight');
  expect(sent.get('type')).toBe('video');
  expect(sent.get('videoEmbeddable')).toBe('true');
  expect(sent.get('key')).toBe(KEY);

  await results.nth(1).click();
  await expect(page.getByTestId('video')).toHaveText('video SECONDVIDEO');
  await expect(page.locator('.choice'), 'a video only looked at makes room').toHaveCount(1);

  // Opened again, the song keeps its video and its results without a new search.
  await page.reload();
  await expect(page.getByTestId('video')).toHaveText('video SECONDVIDEO');
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await expect(results).toHaveCount(2);
  await page.getByRole('button', { name: 'Find a video' }).click();
  await expect(page.getByTestId('video')).toHaveText('video FIRSTVIDEO1');
  expect(searches(asked)).toHaveLength(1);

  await page.getByLabel('Song to find on YouTube').fill('other words');
  await page.getByRole('button', { name: 'Find a video' }).click();
  await expect(page.getByText('Results from YouTube for “other words”')).toBeVisible();
  expect(searches(asked)).toHaveLength(2);

  // The key is kept apart from the library.
  const kept = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const open = indexedDB.open('guitarlibre');
        open.onsuccess = () => {
          const all = open.result.transaction(['songs', 'settings']);
          const songs = all.objectStore('songs').getAll();
          const settings = all.objectStore('settings').getAll();
          all.oncomplete = () => resolve(JSON.stringify([songs.result, settings.result]));
        };
      }),
  );
  expect(kept).toContain('FIRSTVIDEO1');
  expect(kept).not.toContain(KEY);
});

for (const [name, answer, message] of [
  ['the searches of the day are used up', refuse(403, 'The request cannot be completed because you have exceeded your quota.', 'quotaExceeded', 'RATE_LIMIT_EXCEEDED'), 'are used up'],
  ['the searches of the day are used up (429)', refuse(429, 'Quota exceeded', 'rateLimitExceeded', 'RATE_LIMIT_EXCEEDED'), 'are used up'],
  ['the key is wrong', refuse(400, 'API key not valid. Please pass a valid API key.', 'badRequest', 'API_KEY_INVALID'), 'YouTube refused the search key. Check your key below.'],
  ['the key belongs to another site', refuse(403, 'Permission denied on the service.', 'forbidden', 'ACCESS_DENIED'), 'YouTube refused the search key.'],
  ['YouTube cannot be reached', () => null, 'YouTube could not be reached.'],
] as [string, Answer, string][]) {
  test(`says so when ${name}, and offers the other ways`, async ({ page }) => {
    await goOffline(page, 'works', answer);
    await openVideoPanel(page);
    await giveKey(page);
    await page.getByRole('button', { name: 'Find a video' }).click();
    await expect(page.getByRole('alert')).toContainText(message);
    await expect(page.getByRole('link', { name: 'Search on YouTube' })).toBeVisible();
    await page.getByLabel('Add a YouTube video').fill('https://youtu.be/TESTVIDEO01');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByTestId('video')).toHaveText('video TESTVIDEO01');
  });
}

test('says when nothing was found', async ({ page }) => {
  await goOffline(page, 'works', answerWith([]));
  await openVideoPanel(page);
  await giveKey(page);
  await page.getByRole('button', { name: 'Find a video' }).click();
  await expect(page.getByText('YouTube found nothing for “GuitarLibre Rain on the Skylight”. Try fewer words.')).toBeVisible();
  await expect(page.getByTestId('video')).toHaveCount(0);
});

test('without a key, opens the results of YouTube in a new tab', async ({ page }) => {
  const asked = await goOffline(page);
  await openVideoPanel(page);
  await expect(page.getByRole('button', { name: 'Find a video' })).toHaveCount(0);
  const link = page.getByRole('link', { name: 'Search on YouTube' });
  await page.getByLabel('Song to find on YouTube').fill('Rock & roll #1');
  await expect(link).toHaveAttribute('href', 'https://www.youtube.com/results?search_query=Rock+%26+roll+%231');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
  expect(asked, 'nothing is asked before the visitor wants it').toEqual([]);
});

test('with the key of the site, the visitor has nothing to set up', async ({ page }) => {
  const asked = await goOffline(page, 'works', answerWith(RESULTS));
  await page.route('**/GuitarLibre/', async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    expect(html).toContain('<meta name="youtube-key" content="">');
    await route.fulfill({ response, body: html.replace('name="youtube-key" content=""', `name="youtube-key" content="${KEY}"`) });
  });
  await openVideoPanel(page);
  await expect(page.getByText('Search with your own key')).toHaveCount(0);
  await page.getByRole('button', { name: 'Find a video' }).click();
  await expect(page.getByTestId('video')).toHaveText('video FIRSTVIDEO1');
  expect(new URL(searches(asked)[0]).searchParams.get('key')).toBe(KEY);
});
